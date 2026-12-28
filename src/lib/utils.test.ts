import { describe, expect, it } from "vitest";
import { formatDuration } from "./utils";

describe("formatDuration", () => {
  it("returns null when the duration is unknown or zero", () => {
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(undefined)).toBeNull();
    expect(formatDuration(0)).toBeNull();
    expect(formatDuration(-5)).toBeNull();
  });

  it("formats minutes and hours as known durations", () => {
    expect(formatDuration(5)).toBe("5 min");
    expect(formatDuration(15)).toBe("15 min");
    expect(formatDuration(59)).toBe("59 min");
    expect(formatDuration(60)).toBe("1h");
    expect(formatDuration(90)).toBe("1h 30m");
    expect(formatDuration(125)).toBe("2h 5m");
  });

  it("labels estimated reading times distinctly", () => {
    expect(formatDuration(12, true)).toBe("12 min (est.)");
    expect(formatDuration(90, true)).toBe("1h 30m (est.)");
    expect(formatDuration(12, false)).toBe("12 min");
  });
});
