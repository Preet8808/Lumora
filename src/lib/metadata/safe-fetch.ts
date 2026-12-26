import { isSafeUrl } from "./ssrf";

export interface SafeFetchOptions {
  /** Maximum response body size in bytes (default 2 MB). */
  maxBytes?: number;
  /** Overall deadline across redirects in milliseconds (default 5000). */
  timeoutMs?: number;
  /** Maximum number of redirects followed (default 3). */
  maxRedirects?: number;
  headers?: Record<string, string>;
}

export interface SafeFetchResult {
  status: number;
  ok: boolean;
  contentType: string;
  text: string;
  finalUrl: string;
  truncated?: boolean;
}

const ALLOWED_CONTENT_TYPES = [
  "text/html",
  "application/xhtml+xml",
  "text/plain",
];

/**
 * Fetches a remote text resource with SSRF protections:
 * - validates the URL and every redirect hop with `isSafeUrl`
 * - follows redirects manually (max 3) so each hop is re-checked
 * - enforces an overall timeout and a response body size cap
 * - only accepts HTML/plain-text content types
 */
export async function safeFetchText(
  inputUrl: string,
  options: SafeFetchOptions = {}
): Promise<SafeFetchResult> {
  const maxBytes = options.maxBytes ?? 2_000_000;
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxRedirects = options.maxRedirects ?? 3;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let currentUrl = inputUrl;

  try {
    for (let redirects = 0; ; redirects += 1) {
      const check = await isSafeUrl(currentUrl);
      if (!check.safe || !check.url) {
        throw new Error(check.reason || "Blocked URL");
      }

      let res: Response;
      try {
        res = await fetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: options.headers,
        });
      } catch {
        throw new Error("Upstream request failed or timed out");
      }

      // Manual redirect handling — re-validate every hop.
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (location) {
          try {
            await res.body?.cancel();
          } catch {
            // ignore
          }

          if (redirects >= maxRedirects) {
            throw new Error("Too many redirects");
          }

          let nextUrl: string;
          try {
            nextUrl = new URL(location, currentUrl).toString();
          } catch {
            throw new Error("Invalid redirect location");
          }
          currentUrl = nextUrl;
          continue;
        }
      }

      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      const isAllowedType = ALLOWED_CONTENT_TYPES.some((type) =>
        contentType.startsWith(type)
      );

      if (!res.ok || !isAllowedType) {
        try {
          await res.body?.cancel();
        } catch {
          // ignore
        }
        return {
          status: res.status,
          ok: false,
          contentType,
          text: "",
          finalUrl: currentUrl,
        };
      }

      const declaredLength = Number(res.headers.get("content-length") || "0");
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        try {
          await res.body?.cancel();
        } catch {
          // ignore
        }
        return {
          status: res.status,
          ok: false,
          contentType,
          text: "",
          finalUrl: currentUrl,
          truncated: true,
        };
      }

      const reader = res.body?.getReader();
      if (!reader) {
        return { status: res.status, ok: true, contentType, text: "", finalUrl: currentUrl };
      }

      const chunks: Uint8Array[] = [];
      let total = 0;

      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;

          // Oversized bodies are rejected outright, never partially parsed.
          if (total + value.byteLength > maxBytes) {
            try {
              await reader.cancel();
            } catch {
              // ignore
            }
            return {
              status: res.status,
              ok: false,
              contentType,
              text: "",
              finalUrl: currentUrl,
              truncated: true,
            };
          }

          chunks.push(value);
          total += value.byteLength;
        }
      } catch {
        throw new Error("Failed while reading upstream response");
      }

      const buffer = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
      return {
        status: res.status,
        ok: true,
        contentType,
        text: buffer.toString("utf8"),
        finalUrl: currentUrl,
      };
    }
  } finally {
    clearTimeout(timer);
  }
}
