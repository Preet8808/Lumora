import { beforeEach, describe, expect, it, vi } from "vitest";

const lookupMock = vi.hoisted(() => vi.fn());

vi.mock("node:dns/promises", () => ({
  lookup: lookupMock,
}));

import { isBlockedAddress, isSafeUrl, toHttpUrl } from "./ssrf";

beforeEach(() => {
  lookupMock.mockReset();
  lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
});

describe("isBlockedAddress", () => {
  it.each([
    "127.0.0.1",
    "127.255.255.254",
    "10.0.0.1",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "100.127.255.254",
    "0.0.0.0",
    "0.1.2.3",
    "192.0.2.10",
    "198.18.0.1",
    "198.51.100.7",
    "203.0.113.5",
    "224.0.0.1",
    "240.0.0.1",
    "255.255.255.255",
  ])("blocks IPv4 %s", (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "1.1.1.1", "93.184.216.34", "172.15.0.1", "172.32.0.1", "100.63.255.255"])(
    "allows public IPv4 %s",
    (ip) => {
      expect(isBlockedAddress(ip)).toBe(false);
    }
  );

  it.each([
    "::1",
    "::",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:169.254.169.254",
    "::ffff:10.0.0.1",
    "fc00::1",
    "fd12:3456:789a::1",
    "fe80::1",
    "fec0::1",
    "ff02::1",
    "2001:db8::1",
    "2001::1",
    "2002:7f00:1::1",
    "64:ff9b::7f00:1",
  ])("blocks IPv6 %s", (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });

  it.each([
    "2606:4700:4700::1111",
    "2001:4860:4860::8888",
    "::ffff:8.8.8.8",
  ])("allows public IPv6 %s", (ip) => {
    expect(isBlockedAddress(ip)).toBe(false);
  });

  it("treats unknown input as blocked", () => {
    expect(isBlockedAddress("not-an-ip")).toBe(true);
    expect(isBlockedAddress("127.0.0.1:80")).toBe(true);
  });
});

describe("isSafeUrl — syntax and literals", () => {
  it.each([
    ["javascript:alert(1)", "Only HTTP and HTTPS"],
    ["data:text/html,<h1>x</h1>", "Only HTTP and HTTPS"],
    ["file:///etc/passwd", "Only HTTP and HTTPS"],
    ["ftp://example.com/file", "Only HTTP and HTTPS"],
    ["http://user:pass@example.com/", "credentials"],
    ["http://localhost/", "blocked"],
    ["http://LOCALHOST./", "blocked"],
    ["http://foo.localhost/", "blocked"],
    ["http://metadata.google.internal/", "blocked"],
    ["http://printer.local/", "blocked"],
    ["http://service.internal/", "blocked"],
    ["http://127.0.0.1/", "Private, loopback"],
    ["http://2130706433/", "Private, loopback"],
    ["http://0x7f000001/", "Private, loopback"],
    ["http://0177.0.0.1/", "Private, loopback"],
    ["http://169.254.169.254/latest/meta-data", "Private, loopback"],
    ["http://[::1]/", "Private, loopback"],
    ["http://[::ffff:127.0.0.1]/", "Private, loopback"],
    ["http://[fe80::1]/", "Private, loopback"],
    ["not a url", "Malformed URL"],
    ["", "Malformed URL"],
  ])("blocks %s", async (url, reasonPart) => {
    const result = await isSafeUrl(url);
    expect(result.safe).toBe(false);
    expect(result.reason).toContain(reasonPart);
  });

  it("allows public IP literals without DNS lookup", async () => {
    for (const url of [
      "https://8.8.8.8/",
      "https://[2606:4700:4700::1111]/",
      "http://93.184.216.34/path",
    ]) {
      const result = await isSafeUrl(url);
      expect(result.safe).toBe(true);
    }
    expect(lookupMock).not.toHaveBeenCalled();
  });
});

describe("isSafeUrl — DNS resolution", () => {
  it("allows a hostname that resolves to public addresses only", async () => {
    lookupMock.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
    ]);

    const result = await isSafeUrl("https://example.com/article");
    expect(result.safe).toBe(true);
    expect(lookupMock).toHaveBeenCalledWith(
      "example.com",
      expect.objectContaining({ all: true })
    );
  });

  it("blocks a public hostname resolving to loopback (DNS rebinding style)", async () => {
    lookupMock.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);

    const result = await isSafeUrl("https://innocent.example/");
    expect(result.safe).toBe(false);
    expect(result.reason).toContain("resolves to a private");
  });

  it("blocks when ANY resolved address is private (mixed A/AAAA)", async () => {
    lookupMock.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "::1", family: 6 },
    ]);

    const result = await isSafeUrl("https://mixed.example/");
    expect(result.safe).toBe(false);
  });

  it("blocks a hostname resolving to the cloud metadata IP", async () => {
    lookupMock.mockResolvedValue([{ address: "169.254.169.254", family: 4 }]);
    const result = await isSafeUrl("https://metadata-alias.example/");
    expect(result.safe).toBe(false);
  });

  it("blocks when resolution fails", async () => {
    lookupMock.mockRejectedValue(new Error("ENOTFOUND"));
    const result = await isSafeUrl("https://does-not-resolve.example/");
    expect(result.safe).toBe(false);
    expect(result.reason).toContain("could not be resolved");
  });

  it("blocks when resolution returns no addresses", async () => {
    lookupMock.mockResolvedValue([]);
    const result = await isSafeUrl("https://empty.example/");
    expect(result.safe).toBe(false);
  });
});

describe("toHttpUrl", () => {
  it("keeps http/https URLs and rejects everything else", () => {
    expect(toHttpUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
    expect(toHttpUrl("http://example.com/")).toBe("http://example.com/");
    expect(toHttpUrl("javascript:alert(1)")).toBeNull();
    expect(toHttpUrl("data:text/html,x")).toBeNull();
    expect(toHttpUrl(null)).toBeNull();
    expect(toHttpUrl("not a url")).toBeNull();
  });
});
