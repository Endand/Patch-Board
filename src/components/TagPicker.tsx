"use client";

import type { BoardTag } from "@/lib/cards";

/** Choose what a card is about. One tag per card, or none. */
export function TagPicker({
  tags,
  defaultValue = "",
  id,
}: {
  tags: BoardTag[];
  defaultValue?: string;
  id: string;
}) {
  if (tags.length === 0) return null;

  return (
    <label className="flex flex-wrap items-center gap-2 text-xs text-muted" htmlFor={id}>
      <span>About</span>
      <select
        id={id}
        name="tag_id"
        defaultValue={defaultValue}
        className="min-w-0 flex-1 rounded border border-edge bg-background px-2 py-1.5 text-sm text-foreground"
      >
        <option value="">No tag</option>
        {tags.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  );
}
