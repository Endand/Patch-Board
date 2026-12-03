"use client";

import { useState } from "react";
import type { BoardTag } from "@/lib/cards";
import { tagStyle } from "@/components/TagChip";

/**
 * Choose what a card is about: one tag, or none. Laid out as pills in a
 * row, like the type chips above it, so the choice is one click rather than
 * a dropdown. Clicking the chosen tag again clears it.
 */
export function TagPicker({
  tags,
  defaultValue = "",
  id,
}: {
  tags: BoardTag[];
  defaultValue?: string;
  id: string;
}) {
  const [value, setValue] = useState(defaultValue);
  if (tags.length === 0) return null;

  return (
    <fieldset>
      <legend className="sr-only">What it is about</legend>
      <input type="hidden" name="tag_id" value={value} />
      <div
        id={id}
        role="radiogroup"
        className="flex flex-wrap items-center gap-1.5"
      >
        <span className="mr-0.5 text-xs text-muted">About</span>
        {tags.map((t) => {
          const on = value === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setValue(on ? "" : t.id)}
              style={tagStyle(t.color)}
              className={`tag-pill inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition ${
                value && !on ? "opacity-50 hover:opacity-90" : ""
              }`}
            >
              <span aria-hidden className="tag-dot size-1.5 rounded-full" />#
              {t.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
