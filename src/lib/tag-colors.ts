/**
 * Tag colours. Admins can pick any colour; until they do, a tag gets one
 * from this palette based on its name, so the same name is always the same
 * colour and a new board's tags are colourful from the start.
 *
 * Chosen to sit apart from the six feedback type colours (green, amber,
 * orange, red, sky, grey), since tags and types appear side by side.
 */
export const TAG_PALETTE = [
  "#6366f1", // indigo
  "#a855f7", // purple
  "#ec4899", // pink
  "#14b8a6", // teal
  "#84cc16", // lime
  "#3b82f6", // blue
  "#d946ef", // fuchsia
  "#0891b2", // dark cyan
] as const;

export function autoTagColor(name: string): string {
  let hash = 0;
  for (const ch of name.trim().toLowerCase()) {
    hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  }
  return TAG_PALETTE[hash % TAG_PALETTE.length];
}

export const isHexColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);

/** The colour to draw: the admin's choice, or the automatic one. */
export const tagColor = (color: string | null | undefined, name: string) =>
  isHexColor(color) ? color : autoTagColor(name);
