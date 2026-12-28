import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertServerEnv, getAuthSecret } from "./env";

const originalSecret = process.env.AUTH_SECRET;

beforeEach(() => {
  delete process.env.AUTH_SECRET;
});

afterEach(() => {
  if (originalSecret === undefined) {
    delete process.env.AUTH_SECRET;
  } else {
    process.env.AUTH_SECRET = originalSecret;
  }
});

describe("getAuthSecret", () => {
  it("throws when AUTH_SECRET is missing", () => {
    expect(() => getAuthSecret()).toThrow(/not set/);
  });

  it("throws when AUTH_SECRET is too short", () => {
    process.env.AUTH_SECRET = "short-secret";
    expect(() => getAuthSecret()).toThrow(/at least 32/);
  });

  it.each([
    "lumora-super-secret-key-32-chars-long-minimum!",
    "lumora-development-secret-key-32-characters-minimum-for-local-runs",
    "lumora-production-secure-random-secret-key-32-chars-minimum",
  ])("rejects previously leaked secret %s", (secret) => {
    process.env.AUTH_SECRET = secret;
    expect(() => getAuthSecret()).toThrow(/known or placeholder/);
  });

  it.each([
    "replace-with-a-generated-64-char-hex-secret-value-here",
    "change-me-to-a-long-random-secret-value-123456",
    "your-secret-goes-here-and-must-be-long-enough",
    "example-secret-for-local-development-only-123",
  ])("rejects placeholder-like secret %s", (secret) => {
    process.env.AUTH_SECRET = secret;
    expect(() => getAuthSecret()).toThrow(/known or placeholder/);
  });

  it("returns bytes for a valid random secret", () => {
    const secret = "0123456789abcdef".repeat(4);
    process.env.AUTH_SECRET = secret;

    const bytes = getAuthSecret();
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(secret.length);
    expect(() => assertServerEnv()).not.toThrow();
  });

  it("trims surrounding whitespace", () => {
    process.env.AUTH_SECRET = `  ${"a1b2c3d4".repeat(5)}  `;
    expect(getAuthSecret().length).toBe(40);
  });
});

describe("assertServerEnv production database requirement", () => {
  const validSecret = "0123456789abcdef".repeat(4);

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("refuses production without DATABASE_URL (no silent PGlite fallback)", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", validSecret);
    vi.stubEnv("DATABASE_URL", "");
    expect(() => assertServerEnv()).toThrow(/DATABASE_URL is required in production/);
  });

  it("accepts production with AUTH_SECRET and DATABASE_URL", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", validSecret);
    vi.stubEnv("DATABASE_URL", "postgresql://user:pass@localhost:5432/lumora");
    expect(() => assertServerEnv()).not.toThrow();
  });

  it("does not require DATABASE_URL outside production", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("AUTH_SECRET", validSecret);
    vi.stubEnv("DATABASE_URL", "");
    expect(() => assertServerEnv()).not.toThrow();
  });
});
