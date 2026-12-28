import { describe, expect, it } from "vitest";
import {
  FOLDER_PALETTE,
  NEW_ITEM_WINDOW_DAYS,
  PALETTE,
  collectionAccent,
  collectionColorForCount,
  isNewItem,
  paletteColorAt,
  tagAccent,
  tagColorForName,
  typeAccent,
} from "./design";

describe("design helpers", () => {
  it("cycles the folder palette deterministically for any index", () => {
    expect(paletteColorAt(0)).toBe(FOLDER_PALETTE[0]);
    expect(paletteColorAt(FOLDER_PALETTE.length)).toBe(FOLDER_PALETTE[0]);
    expect(paletteColorAt(-1)).toBe(FOLDER_PALETTE[FOLDER_PALETTE.length - 1]);
    expect(paletteColorAt(7)).toBe(FOLDER_PALETTE[7 % FOLDER_PALETTE.length]);
    expect(collectionColorForCount(0)).toBe(FOLDER_PALETTE[0]);
    expect(collectionColorForCount(5)).toBe(FOLDER_PALETTE[5]);
  });

  it("keeps palette collection colors and maps legacy colors deterministically", () => {
    expect(collectionAccent({ id: "a", color: PALETTE.blue })).toBe(PALETTE.blue);
    expect(collectionAccent({ id: "a", color: "#2b62d9" })).toBe(PALETTE.blue);

    const legacy = collectionAccent({ id: "collection-1", color: "#6366f1" });
    expect(FOLDER_PALETTE).toContain(legacy);
    expect(collectionAccent({ id: "collection-1", color: "#6366f1" })).toBe(legacy);
  });

  it("derives stable tag accents from palette colors or names", () => {
    expect(tagAccent({ name: "react", color: PALETTE.pink })).toBe(PALETTE.pink);
    expect(tagAccent({ name: "React", color: "#3b82f6" })).toBe(tagColorForName("react"));
    expect(tagColorForName("react")).toBe(tagColorForName("REACT"));
    expect(FOLDER_PALETTE).toContain(tagColorForName("react"));
  });

  it("maps content types to the palette", () => {
    expect(typeAccent("youtube")).toBe(PALETTE.red);
    expect(typeAccent("github")).toBe(PALETTE.gray);
    expect(typeAccent("reddit")).toBe(PALETTE.orange);
    expect(typeAccent("article")).toBe(PALETTE.blue);
    expect(typeAccent("other")).toBe(PALETTE.yellow);
  });

  it("marks only items saved within the NEW window as new", () => {
    const now = Date.UTC(2026, 11, 28, 12, 0, 0);
    const day = 24 * 60 * 60 * 1000;
    expect(NEW_ITEM_WINDOW_DAYS).toBe(7);
    expect(isNewItem(new Date(now - 2 * day), now)).toBe(true);
    expect(isNewItem(new Date(now - 7 * day), now)).toBe(true);
    expect(isNewItem(new Date(now - 7 * day - 1000), now)).toBe(false);
    expect(isNewItem(new Date(now + day), now)).toBe(true);
    expect(isNewItem("not-a-date", now)).toBe(false);
  });
});
