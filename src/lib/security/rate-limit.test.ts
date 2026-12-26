import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearKey,
  consumeRateLimit,
  getClientIp,
  getFailureState,
  recordFailure,
  resetAllRateLimits,
} from "./rate-limit";

beforeEach(() => {
  resetAllRateLimits();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("consumeRateLimit", () => {
  it("allows requests up to the limit then rejects with retry-after", () => {
    const first = consumeRateLimit("user:1", 2, 60_000);
    expect(first).toMatchObject({ allowed: true, remaining: 1 });

    const second = consumeRateLimit("user:1", 2, 60_000);
    expect(second).toMatchObject({ allowed: true, remaining: 0 });

    const third = consumeRateLimit("user:1", 2, 60_000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBe(60);
  });

  it("resets after the window elapses", () => {
    consumeRateLimit("user:2", 1, 10_000);
    expect(consumeRateLimit("user:2", 1, 10_000).allowed).toBe(false);

    vi.advanceTimersByTime(10_000);
    expect(consumeRateLimit("user:2", 1, 10_000).allowed).toBe(true);
  });

  it("tracks buckets independently", () => {
    consumeRateLimit("a", 1, 10_000);
    expect(consumeRateLimit("a", 1, 10_000).allowed).toBe(false);
    expect(consumeRateLimit("b", 1, 10_000).allowed).toBe(true);
  });
});

describe("login failure tracking", () => {
  it("counts failures and exposes retry-after until reset", () => {
    expect(getFailureState("login-fail:ip:email").count).toBe(0);

    recordFailure("login-fail:ip:email", 60_000);
    recordFailure("login-fail:ip:email", 60_000);
    const state = getFailureState("login-fail:ip:email");
    expect(state.count).toBe(2);
    expect(state.retryAfterSeconds).toBe(60);

    clearKey("login-fail:ip:email");
    expect(getFailureState("login-fail:ip:email").count).toBe(0);
  });

  it("expires failure windows", () => {
    recordFailure("k", 5_000);
    vi.advanceTimersByTime(5_000);
    expect(getFailureState("k")).toEqual({ count: 0, retryAfterSeconds: 0 });
  });
});

describe("getClientIp", () => {
  it("uses the first forwarded address", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" });
    expect(getClientIp(headers)).toBe("203.0.113.9");
  });

  it("falls back to x-real-ip then unknown", () => {
    expect(getClientIp(new Headers({ "x-real-ip": "203.0.113.10" }))).toBe("203.0.113.10");
    expect(getClientIp(new Headers())).toBe("unknown");
  });
});
