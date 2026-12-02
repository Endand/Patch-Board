"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CARD_TYPE_META, formatDate } from "@/lib/cards";
import {
  ANONYMOUS,
  typesIn,
  withRanks,
  type Contributor,
} from "@/lib/contributors";

/**
 * Who has given the most feedback, most first.
 *
 * Ranks are worked out before filtering and kept, so narrowing the list never
 * renumbers it: someone ranked 4th stays 4th with the top three filtered out.
 * People on equal totals share a rank.
 */
export function ContributorTable({
  contributors,
  boardSlug,
  showBoards = false,
  idPrefix,
}: {
  contributors: Contributor[];
  /** When set, a name links to that board filtered to the person. */
  boardSlug?: string;
  /** Show how many boards each person posted on, for organizations. */
  showBoards?: boolean;
  idPrefix: string;
}) {
  const [minimum, setMinimum] = useState(1);
  const [query, setQuery] = useState("");

  const named = useMemo(
    () => contributors.filter((c) => c.key !== ANONYMOUS),
    [contributors],
  );
  const anonymous = contributors.find((c) => c.key === ANONYMOUS)?.total ?? 0;

  const ranked = useMemo(() => withRanks(named), [named]);

  const needle = query.trim().toLowerCase();
  const shown = ranked.filter(
    (c) => c.total >= minimum && (!needle || c.key.includes(needle)),
  );
  const top = named[0]?.total ?? 1;

  if (named.length === 0) {
    return (
      <p className="text-sm text-muted">
        Nobody has put a name on their feedback yet.
      </p>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="block" htmlFor={`${idPrefix}-min`}>
          <span className="mb-1 block text-xs text-muted">At least</span>
          <span className="flex items-center gap-2">
            <input
              id={`${idPrefix}-min`}
              type="number"
              min={1}
              max={top}
              value={minimum}
              onChange={(e) =>
                setMinimum(Math.max(1, Number(e.target.value) || 1))
              }
              className="w-20 rounded border border-edge bg-background px-2 py-1.5 text-sm tabular-nums"
            />
            <span className="text-xs text-muted">
              {minimum === 1 ? "piece" : "pieces"} of feedback
            </span>
          </span>
        </label>
        <label className="block min-w-0 flex-1" htmlFor={`${idPrefix}-q`}>
          <span className="mb-1 block text-xs text-muted">Name</span>
          <input
            id={`${idPrefix}-q`}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            className="w-full rounded border border-edge bg-background px-2.5 py-1.5 text-sm"
          />
        </label>
        <p className="w-full text-xs text-muted">
          Showing {shown.length} of {named.length}{" "}
          {named.length === 1 ? "person" : "people"}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-edge text-left text-xs text-muted">
              <th className="w-10 py-2 pr-2 font-medium">#</th>
              <th className="py-2 pr-3 font-medium">Name</th>
              <th className="py-2 pr-3 text-right font-medium">Feedback</th>
              <th className="py-2 pr-3 font-medium">By type</th>
              {showBoards && (
                <th className="py-2 pr-3 text-right font-medium">Boards</th>
              )}
              <th className="py-2 font-medium">Last posted</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.key} className="border-b border-edge last:border-0">
                <td className="py-2 pr-2 tabular-nums text-muted">{c.rank}</td>
                <td className="py-2 pr-3 font-medium">
                  {boardSlug ? (
                    <Link
                      href={`/b/${boardSlug}?from=${encodeURIComponent(c.key)}`}
                      className="hover:underline"
                      title={`Show only ${c.label}'s feedback`}
                    >
                      {c.label}
                    </Link>
                  ) : (
                    c.label
                  )}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {c.total}
                </td>
                <td className="py-2 pr-3">
                  <span className="flex flex-wrap gap-1">
                    {typesIn(c.byType).map((t) => (
                      <span
                        key={t}
                        title={`${c.byType[t]} ${CARD_TYPE_META[t].label}`}
                        className={`chip ${CARD_TYPE_META[t].tone} inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums`}
                      >
                        <span aria-hidden>{CARD_TYPE_META[t].glyph}</span>
                        {c.byType[t]}
                      </span>
                    ))}
                  </span>
                </td>
                {showBoards && (
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {c.boards}
                  </td>
                )}
                <td className="py-2 text-xs text-muted">{formatDate(c.last)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {shown.length === 0 && (
        <p className="mt-3 text-sm text-muted">
          Nobody matches. Lower the minimum or clear the search.
        </p>
      )}
      {anonymous > 0 && (
        <p className="mt-3 text-xs text-muted">
          {anonymous === 1
            ? "1 piece of feedback had no name and is not ranked."
            : `${anonymous} pieces of feedback had no name and are not ranked.`}
        </p>
      )}
    </div>
  );
}
