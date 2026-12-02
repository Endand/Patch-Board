"use client";

import type { Contributor } from "@/lib/contributors";

/**
 * Narrow feedback to one person. Admin only: names are already on every card,
 * but lining up everything one person said is a moderation view, not a
 * reading one.
 */
export function FromFilter({
  contributors,
  value,
  onChange,
  id,
}: {
  contributors: Contributor[];
  /** A contributor key, or null for everyone. */
  value: string | null;
  onChange: (next: string | null) => void;
  id: string;
}) {
  // One person, or nobody named, is not worth a filter.
  if (contributors.length < 2) return null;

  return (
    <label className="flex items-center gap-1.5 text-xs text-muted">
      <span>From</span>
      <select
        id={id}
        value={value ?? "__all__"}
        onChange={(e) =>
          onChange(e.target.value === "__all__" ? null : e.target.value)
        }
        className={`max-w-[12rem] rounded-full border px-2.5 py-1 text-xs ${
          value !== null
            ? "border-accent bg-accent-soft font-medium text-foreground"
            : "border-edge bg-surface text-foreground"
        }`}
      >
        <option value="__all__">Everyone</option>
        {contributors.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label} ({c.total})
          </option>
        ))}
      </select>
    </label>
  );
}
