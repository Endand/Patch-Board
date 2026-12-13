"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { deleteFinishedCards } from "@/app/actions";

type Finished = "fixed" | "wontfix";

/** How long there is to change your mind after the click. */
const UNDO_SECONDS = 5;

/**
 * Clear out feedback that has been dealt with: fixed, won't fix, or both.
 * One click does it. Deleting cannot be reversed, so it waits a few seconds
 * first with an Undo, rather than asking for a second click. Leaving the page
 * goes ahead with it.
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
  const [waiting, setWaiting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queued = useRef<Finished[] | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (queued.current) void deleteFinishedCards(slug, queued.current);
      queued.current = null;
    },
    [slug],
  );

  const queue = (statuses: Finished[], label: string) => {
    setError(null);
    setWaiting(label);
    queued.current = statuses;
    timer.current = setTimeout(() => {
      queued.current = null;
      start(async () => {
        const r = await deleteFinishedCards(slug, statuses);
        setWaiting(null);
        if (!r.ok) setError(r.error);
      });
    }, UNDO_SECONDS * 1000);
  };

  const undo = () => {
    if (timer.current) clearTimeout(timer.current);
    queued.current = null;
    setWaiting(null);
  };

  if (!waiting && !error && fixed + wontfix === 0) return null;

  const button =
    "rounded border border-edge px-2 py-0.5 text-xs text-muted hover:border-rose-500/40 hover:text-rose-500";

  return (
    <div className="mt-4 flex min-h-6 flex-wrap items-center gap-2 text-xs text-muted">
      {waiting ? (
        <>
          <span role="status">Deleting {waiting}...</span>
          {!deleting && (
            <button
              type="button"
              onClick={undo}
              className="font-medium text-accent hover:underline"
            >
              Undo
            </button>
          )}
        </>
      ) : (
        <>
          {fixed + wontfix > 0 && <span>Delete finished feedback:</span>}
          {fixed > 0 && (
            <button
              type="button"
              onClick={() => queue(["fixed"], `${fixed} fixed`)}
              className={button}
            >
              Fixed ({fixed})
            </button>
          )}
          {wontfix > 0 && (
            <button
              type="button"
              onClick={() => queue(["wontfix"], `${wontfix} won't fix`)}
              className={button}
            >
              Won&apos;t fix ({wontfix})
            </button>
          )}
          {fixed > 0 && wontfix > 0 && (
            <button
              type="button"
              onClick={() =>
                queue(
                  ["fixed", "wontfix"],
                  `${fixed} fixed and ${wontfix} won't fix`,
                )
              }
              className={button}
            >
              Both ({fixed + wontfix})
            </button>
          )}
        </>
      )}
      {error && (
        <span className="text-rose-500" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
