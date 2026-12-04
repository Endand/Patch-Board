"use client";

import { useState, useTransition } from "react";
import { releaseCard } from "@/app/actions";
import type { CardStatus } from "@/lib/cards";

type Taker = { id: string; label: string; days: number; you: boolean };

/** Past this, work that is still not done is shown as stalled. */
const STALLED_DAYS = 14;

const age = (days: number) =>
  days === 0 ? "today" : days === 1 ? "1 day" : `${days} days`;

/**
 * Who has a piece of feedback on their to-do list, and for how long. Admins
 * can take it back when it has stalled, which reopens it for someone else.
 */
export function TakenBy({
  slug,
  cardId,
  status,
  takers,
  canRelease,
  onRelease,
  onError,
}: {
  slug: string;
  cardId: string;
  status: CardStatus;
  takers: Taker[];
  canRelease: boolean;
  /** Shows the card as taken back at once, before the server answers. */
  onRelease?: () => void;
  /** Where to report a refusal, since this line is gone by then. */
  onError?: (error: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (takers.length === 0) return null;

  const finished = status === "fixed" || status === "wontfix";
  const oldest = Math.max(...takers.map((t) => t.days));
  const stalled = !finished && oldest >= STALLED_DAYS;
  const names = takers.map((t) => (t.you ? "you" : t.label)).join(", ");

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={stalled ? "font-medium text-amber-500" : undefined}
        title={takers
          .map(
            (t) =>
              `${t.you ? "You" : t.label}: taken ${age(t.days)}${t.days ? " ago" : ""}`,
          )
          .join("\n")}
      >
        {finished ? "Done by" : "Taken by"} {names}
        {!finished && (
          <>
            {" · "}
            {stalled ? `stalled ${age(oldest)}` : age(oldest)}
          </>
        )}
      </span>

      {canRelease &&
        !finished &&
        (confirming ? (
          <>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  onRelease?.();
                  const r = await releaseCard(slug, cardId);
                  if (r.ok) setConfirming(false);
                  else (onError ?? setError)(r.error);
                })
              }
              className="font-medium text-rose-500 hover:underline disabled:opacity-50"
            >
              {pending ? "Reopening..." : "Take back and reopen"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="hover:text-foreground"
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            title="Take it off their to-do list and reopen it for someone else"
            className="hover:text-foreground"
          >
            Release
          </button>
        ))}
      {error && <span className="text-rose-500">{error}</span>}
    </span>
  );
}
