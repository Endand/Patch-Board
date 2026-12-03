"use client";

import { useState, useTransition } from "react";

type Result = { ok: true; message?: string } | { ok: false; error: string };

/**
 * Hand ownership to another admin, behind a confirmation. Shown only to the
 * current owner. They stay on as an admin, so nothing is lost by accident.
 */
export function MakeOwner({
  label,
  what,
  run,
}: {
  label: string;
  what: "board" | "organization";
  run: () => Promise<Result>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="text-xs text-muted hover:text-foreground"
      >
        Make owner
      </button>
    );
  }

  return (
    <span className="flex w-full flex-wrap items-center gap-2 rounded border border-edge bg-surface px-2.5 py-2 text-xs sm:w-auto">
      <span>
        Hand this {what} to {label}? You stay an admin, and only they can
        delete it or hand it on.
      </span>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await run();
            if (r.ok) setConfirming(false);
            setError(r.ok ? null : r.error);
          })
        }
        className="btn-primary rounded px-2 py-1 font-medium disabled:opacity-50"
      >
        {pending ? "Handing over..." : "Make owner"}
      </button>
      <button
        type="button"
        onClick={() => setConfirming(false)}
        className="text-muted hover:text-foreground"
      >
        Cancel
      </button>
      {error && <span className="text-rose-500">{error}</span>}
    </span>
  );
}
