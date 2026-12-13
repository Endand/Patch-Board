"use client";

import { useState, useTransition } from "react";
import { deleteFinishedCards } from "@/app/actions";
import type { Card } from "@/lib/cards";
import { ConfirmDialog } from "@/components/ConfirmDialog";

type Finished = "fixed" | "wontfix";

/**
 * Clear out feedback that has been dealt with: fixed, won't fix, or both,
 * after a confirmation. It works on the cards it is given, so on a filtered
 * board it only counts and deletes what the filter is showing.
 */
export function DeleteFinished({
  slug,
  cards,
  filtering,
}: {
  slug: string;
  cards: Card[];
  filtering: boolean;
}) {
  const fixed = cards.filter((c) => c.status === "fixed").length;
  const wontfix = cards.filter((c) => c.status === "wontfix").length;
  const [asking, setAsking] = useState<Finished[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, start] = useTransition();

  const choices: { label: string; count: number; statuses: Finished[] }[] = [
    { label: "Fixed", count: fixed, statuses: ["fixed"] },
    { label: "Won't fix", count: wontfix, statuses: ["wontfix"] },
  ];
  const shown = choices.filter((c) => c.count > 0);
  if (shown.length === 2) {
    shown.push({
      label: "Both",
      count: fixed + wontfix,
      statuses: ["fixed", "wontfix"],
    });
  }
  if (shown.length === 0 && !error) return null;

  const count =
    (asking?.includes("fixed") ? fixed : 0) +
    (asking?.includes("wontfix") ? wontfix : 0);
  const what = asking
    ?.map((s) => (s === "fixed" ? "fixed" : "won't fix"))
    .join(" or ");

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted">
      {shown.length > 0 && <span>Delete finished feedback:</span>}
      {shown.map((c) => (
        <button
          key={c.label}
          type="button"
          disabled={deleting}
          onClick={() => setAsking(c.statuses)}
          className="rounded border border-edge px-2 py-0.5 text-xs text-muted hover:border-rose-500/40 hover:text-rose-500 disabled:opacity-50"
        >
          {c.label} ({c.count})
        </button>
      ))}
      {deleting && <span role="status">Deleting...</span>}
      {error && (
        <span className="text-rose-500" role="alert">
          {error}
        </span>
      )}

      {asking && (
        <ConfirmDialog
          title={`Delete ${count} ${count === 1 ? "card" : "cards"}?`}
          confirmLabel="Delete"
          onClose={() => setAsking(null)}
          onConfirm={() =>
            start(async () => {
              setError(null);
              const r = await deleteFinishedCards(
                slug,
                cards
                  .filter((c) => asking.some((s) => s === c.status))
                  .map((c) => c.id),
              );
              if (!r.ok) setError(r.error);
            })
          }
        >
          {filtering
            ? `Everything marked ${what} that matches your current filter will be deleted for good, along with its votes. The rest of the board stays.`
            : `Everything marked ${what} on this board will be deleted for good, along with its votes. Open and acknowledged feedback stays.`}
        </ConfirmDialog>
      )}
    </div>
  );
}
