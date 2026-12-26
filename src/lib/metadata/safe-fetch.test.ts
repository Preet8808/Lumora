import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lookupMock = vi.hoisted(() => vi.fn());

vi.mock("node:dns/promises", () => ({
  lookup: lookupMock,
}));

import { safeFetchText } from "./safe-fetch";

const fetchMock = vi.fn();

function redirect(location: string, status = 302): Response {
  return new Response(null, { status, headers: { location } });
}

function htmlResponse(body: string, headers: Record<string, string> = {}): Response {
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", ...headers },
  });
}

beforeEach(() => {
  lookupMock.mockReset();
  lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("safeFetchText", () => {
  it("fetches a public HTML page", async () => {
    fetchMock.mockResolvedValueOnce(htmlResponse("<html><title>Hello</title></html>"));

    const result = await safeFetchText("https://public.example/page");

    expect(result).toMatchObject({
      ok: true,
      status: 200,
      finalUrl: "https://public.example/page",
    });
    expect(result.text).toContain("<title>Hello</title>");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });

  it("follows safe redirect hops and re-validates each one", async () => {
    fetchMock
      .mockResolvedValueOnce(redirect("https://public.example/next"))
      .mockResolvedValueOnce(htmlResponse("<html>ok</html>"));

    const result = await safeFetchText("https://public.example/start");

    expect(result.ok).toBe(true);
    expect(result.finalUrl).toBe("https://public.example/next");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(lookupMock).toHaveBeenCalledWith(
      "public.example",
      expect.objectContaining({ all: true })
    );
  });

  it("blocks a redirect to a loopback IP without following it", async () => {
    fetchMock.mockResolvedValueOnce(redirect("http://127.0.0.1:8080/internal"));

    await expect(safeFetchText("https://public.example/start")).rejects.toThrow(
      /Private, loopback or reserved/
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("blocks a redirect to a hostname that resolves to a private address", async () => {
    lookupMock
      .mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }])
      .mockResolvedValueOnce([{ address: "10.0.0.5", family: 4 }]);
    fetchMock.mockResolvedValueOnce(redirect("https://internal-alias.example/secret"));

    await expect(safeFetchText("https://public.example/start")).rejects.toThrow(
      /resolves to a private/
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("blocks a redirect to cloud metadata host and non-http schemes", async () => {
    fetchMock.mockResolvedValueOnce(redirect("http://metadata.google.internal/computeMetadata"));
    await expect(safeFetchText("https://public.example/a")).rejects.toThrow(/blocked/i);

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(redirect("file:///etc/passwd"));
    await expect(safeFetchText("https://public.example/b")).rejects.toThrow(/Only HTTP and HTTPS/);

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(redirect("https://user:pass@public.example/c"));
    await expect(safeFetchText("https://public.example/c")).rejects.toThrow(/credentials/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("stops after the maximum number of redirects", async () => {
    fetchMock.mockImplementation(async () => redirect("https://public.example/loop"));

    await expect(
      safeFetchText("https://public.example/start", { maxRedirects: 3 })
    ).rejects.toThrow(/Too many redirects/);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("rejects non-HTML content types", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("binary-data", {
        status: 200,
        headers: { "content-type": "application/octet-stream" },
      })
    );

    const result = await safeFetchText("https://public.example/file.bin");
    expect(result.ok).toBe(false);
    expect(result.text).toBe("");
  });

  it("rejects bodies that declare an oversized Content-Length", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("<html>small actually</html>", {
        status: 200,
        headers: {
          "content-type": "text/html",
          "content-length": String(5_000_000),
        },
      })
    );

    const result = await safeFetchText("https://public.example/huge", { maxBytes: 1024 });
    expect(result.ok).toBe(false);
    expect(result.text).toBe("");
    expect(result.truncated).toBe(true);
  });

  it("rejects streamed bodies that exceed the size cap", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(800));
        controller.enqueue(new Uint8Array(800));
        controller.close();
      },
    });
    fetchMock.mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: { "content-type": "text/html" },
      })
    );

    const result = await safeFetchText("https://public.example/stream", { maxBytes: 1000 });
    expect(result.ok).toBe(false);
    expect(result.text).toBe("");
    expect(result.truncated).toBe(true);
  });

  it("rejects non-2xx responses", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("<html>not found</html>", {
        status: 404,
        headers: { "content-type": "text/html" },
      })
    );

    const result = await safeFetchText("https://public.example/missing");
    expect(result.ok).toBe(false);
    expect(result.status).toBe(404);
  });

  it("aborts requests that exceed the timeout", async () => {
    fetchMock.mockImplementation(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        })
    );

    await expect(
      safeFetchText("https://public.example/slow", { timeoutMs: 40 })
    ).rejects.toThrow(/failed or timed out/);
  });

  it("rejects blocked initial URLs before fetching", async () => {
    await expect(safeFetchText("http://127.0.0.1/admin")).rejects.toThrow(/blocked|Private/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
