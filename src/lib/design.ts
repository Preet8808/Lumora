/**
 * Design tokens for the neo-brutalist reskin, extracted from the reference
 * screenshot (Phase 7.1). Keep these values in sync with the CSS variables
 * in `src/app/globals.css`.
 */
export const PALETTE = {
  pink: "#F0568A",
  orange: "#F2792F",
  yellow: "#FFCE2E",
  blue: "#2B62D9",
  gray: "#9BA1A6",
  red: "#E5484D",
  green: "#25C48B",
  ink: "#111111",
  paper: "#FFFEF8",
} as const;

export type PaletteColor = (typeof PALETTE)[keyof typeof PALETTE];

/** Flat saturated fills used for folder tabs, icon tiles and tag chips. */
export const FOLDER_PALETTE = [
  PALETTE.pink,
  PALETTE.orange,
  PALETTE.yellow,
  PALETTE.blue,
  PALETTE.gray,
  PALETTE.red,
] as const;

export const NEW_ITEM_WINDOW_DAYS = 7;
export const NEW_ITEM_WINDOW_MS = NEW_ITEM_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export function normalizeHex(hex: string | null | undefined): string | null {
  if (!hex) return null;
  const trimmed = hex.trim().toUpperCase();
  return /^#[0-9A-F]{6}$/.test(trimmed) ? trimmed : null;
}

function isFolderPaletteColor(color: string | null | undefined): boolean {
  const hex = normalizeHex(color);
  return hex !== null && (FOLDER_PALETTE as readonly string[]).includes(hex);
}

/** Cycles the folder/tag palette deterministically for any (including negative) index. */
export function paletteColorAt(index: number): string {
  const length = FOLDER_PALETTE.length;
  const safeIndex = ((Math.trunc(index) % length) + length) % length;
  return FOLDER_PALETTE[safeIndex];
}

/** FNV-1a 32-bit hash — stable across server and client renders. */
export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Collection accent: stored palette colors are kept as-is; legacy/custom
 * colors are mapped deterministically from the collection id.
 */
export function collectionAccent(collection: {
  id: string;
  color?: string | null;
}): string {
  if (isFolderPaletteColor(collection.color)) {
    return normalizeHex(collection.color) as string;
  }
  return paletteColorAt(hashString(collection.id));
}

/** Tag accent: stored palette colors win, otherwise derived from the tag name. */
export function tagAccent(tag: { name: string; color?: string | null }): string {
  if (isFolderPaletteColor(tag.color)) {
    return normalizeHex(tag.color) as string;
  }
  return paletteColorAt(hashString(tag.name.trim().toLowerCase()));
}

/** Deterministic default color for newly created tags. */
export function tagColorForName(name: string): string {
  return paletteColorAt(hashString(name.trim().toLowerCase()));
}

/**
 * Deterministic color for newly created collections, cycling the palette in
 * creation order. `count` is the number of collections the user already has.
 */
export function collectionColorForCount(count: number): string {
  return paletteColorAt(Math.max(0, Math.trunc(count)));
}

export const TYPE_ACCENTS: Record<string, string> = {
  youtube: PALETTE.red,
  github: PALETTE.gray,
  reddit: PALETTE.orange,
  article: PALETTE.blue,
  website: PALETTE.yellow,
};

export function typeAccent(type: string): string {
  return TYPE_ACCENTS[type] ?? PALETTE.yellow;
}

/** NEW badge recency window (real `savedAt` data, default N = 7 days). */
export function isNewItem(
  savedAt: Date | string | number,
  now: number = Date.now()
): boolean {
  const time = savedAt instanceof Date ? savedAt.getTime() : new Date(savedAt).getTime();
  if (Number.isNaN(time)) return false;
  return Math.max(0, now - time) <= NEW_ITEM_WINDOW_MS;
}
