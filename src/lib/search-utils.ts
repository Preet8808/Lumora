/** Escapes LIKE/ILIKE wildcards so user input is matched literally. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/** Builds a `%term%` ILIKE pattern with wildcard characters escaped. */
export function toLikePattern(value: string): string {
  return `%${escapeLikePattern(value)}%`;
}

/**
 * Extracts a short snippet around the first matching token from a note.
 * The original casing of the note is preserved.
 */
export function extractNoteSnippet(content: string, tokens: string[]): string | undefined {
  const lower = content.toLowerCase();
  for (const token of tokens) {
    const needle = token.toLowerCase();
    if (!needle) continue;
    const idx = lower.indexOf(needle);
    if (idx === -1) continue;
    const start = Math.max(0, idx - 20);
    const end = Math.min(content.length, idx + 40);
    return `Note: "...${content.slice(start, end)}..."`;
  }
  return undefined;
}
