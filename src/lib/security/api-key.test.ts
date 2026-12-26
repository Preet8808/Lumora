import { describe, expect, it } from "vitest";
import {
  API_KEY_PREFIX,
  generateApiKeyToken,
  getApiKeyDisplayPrefix,
  hashApiKey,
} from "./api-key";
import { safeExternalUrl } from "@/lib/utils";

describe("API key helpers", () => {
  it("generates high-entropy prefixed tokens", () => {
    const a = generateApiKeyToken();
    const b = generateApiKeyToken();

    expect(a.startsWith(API_KEY_PREFIX)).toBe(true);
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
  });

  it("hashes tokens deterministically as 64-char hex and never equals plaintext", () => {
    const token = generateApiKeyToken();
    const hash = hashApiKey(token);

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashApiKey(token));
    expect(hash).not.toContain(token);
    expect(hash).not.toBe(token);
  });

  it("produces a short non-sensitive display prefix", () => {
    const token = generateApiKeyToken();
    const prefix = getApiKeyDisplayPrefix(token);

    expect(prefix.length).toBe(12);
    expect(token.startsWith(prefix)).toBe(true);
  });
});

describe("safeExternalUrl", () => {
  it("allows only absolute http/https URLs", () => {
    expect(safeExternalUrl("https://example.com/x")).toBe("https://example.com/x");
    expect(safeExternalUrl("http://example.com/")).toBe("http://example.com/");
    expect(safeExternalUrl("javascript:alert(1)")).toBe("#");
    expect(safeExternalUrl("data:text/html,<script>alert(1)</script>")).toBe("#");
    expect(safeExternalUrl("vbscript:msgbox(1)")).toBe("#");
    expect(safeExternalUrl("/relative/path")).toBe("#");
    expect(safeExternalUrl("")).toBe("#");
  });
});
