"use client";

import { useState, useTransition } from "react";
import { deleteFinishedCards } from "@/app/actions";
import { ConfirmDialog } from "@/components/ConfirmDialog";

type Finished = "fixed" | "wontfix";

/**
 * Clear out a board's feedback that has been dealt with: fixed, won't fix,
 * or both, after a confirmation.
 */
export function DeleteFinished({
  slug,
  fixed,
  wontfix,
}: {
  slug: string;
  fixed: number;
  wontfix: number;
}) {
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
    <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted">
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
              const r = await deleteFinishedCards(slug, asking);
              if (!r.ok) setError(r.error);
            })
          }
        >
          Everything marked {what} on this board will be deleted for good,
          along with its votes. Open and acknowledged feedback stays.
        </ConfirmDialog>
      )}
    </div>
  );
}
