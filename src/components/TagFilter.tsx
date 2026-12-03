"use client";

import type { BoardTag, Card } from "@/lib/cards";
import { tagStyle } from "@/components/TagChip";

/** The key used for cards that carry no tag, so they can be filtered too. */
export const UNTAGGED = "";

/** Cards whose tag is among those chosen; everything when nothing is chosen. */
export function filterByTag(cards: Card[], chosen: Set<string>): Card[] {
  if (chosen.size === 0) return cards;
  return cards.filter((c) => chosen.has(c.tag_id ?? UNTAGGED));
}

/**
 * Narrow feedback to what it is about. Several tags can be chosen and a card
 * matches any of them, since each card carries at most one.
 *
 * Styled as outlined pills with a # so they never read as the colored type
 * chips beside them: type says what kind of feedback, tag says what it is
 * about.
 */
export function TagFilter({
  tags,
  cards,
  chosen,
  onToggle,
}: {
  tags: BoardTag[];
  /** The cards the counts are taken from. */
  cards: Card[];
  chosen: Set<string>;
  onToggle: (tagId: string) => void;
}) {
  if (tags.length === 0) return null;

  const counts = new Map<string, number>();
  for (const card of cards) {
    const key = card.tag_id ?? UNTAGGED;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const options = [
    ...tags.map((t) => ({ id: t.id, label: `#${t.name}`, color: t.color })),
    ...(counts.get(UNTAGGED)
      ? [{ id: UNTAGGED, label: "Untagged", color: null as string | null }]
      : []),
  ].filter((o) => (counts.get(o.id) ?? 0) > 0 || chosen.has(o.id));

  if (options.length === 0) return null;

  return (
    <div
      className="flex flex-wrap items-center gap-1.5"
      role="group"
      aria-label="Filter by tag"
    >
      {options.map((o) => {
        const on = chosen.has(o.id);
        return (
          <button
            key={o.id || "untagged"}
            type="button"
            onClick={() => onToggle(o.id)}
            aria-pressed={on}
            style={o.color ? tagStyle(o.color) : undefined}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition ${
              o.color
                ? "tag-pill"
                : on
                  ? "border-2 border-foreground font-semibold"
                  : "border border-dashed border-edge-strong"
            } ${chosen.size > 0 && !on ? "opacity-45 hover:opacity-80" : ""}`}
          >
            {o.color && (
              <span aria-hidden className="tag-dot size-1.5 rounded-full" />
            )}
            {o.label}
            <span className="ml-1.5 tabular-nums opacity-70">
              {counts.get(o.id) ?? 0}
            </span>
          </button>
        );
      })}
    </div>
  );
}
