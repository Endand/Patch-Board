"use client";

import { useState, useTransition } from "react";
import { assignCard } from "@/app/actions";

export type TeamMember = { id: string; label: string };

/**
 * Hand a card to one of the board's admins or contributors, putting it on
 * their to-do list. Shown to admins only; people who already have the card
 * are left out of the list.
 */
export function AssignCard({
  slug,
  cardId,
  team,
  onAssign,
  onError,
}: {
  slug: string;
  cardId: string;
  team: TeamMember[];
  /** Shows the card as theirs at once, before the server answers. */
  onAssign: (member: TeamMember) => void;
  onError: (error: string) => void;
}) {
  const [, start] = useTransition();
  // Back to the prompt after each pick, so the next pick fires a change too.
  const [round, setRound] = useState(0);

  if (team.length === 0) return null;

  return (
    <label className="relative inline-flex items-center" title="Put it on someone's to-do list">
      <span className="sr-only">Assign to</span>
      <select
        key={round}
        defaultValue=""
        onChange={(e) => {
          const member = team.find((m) => m.id === e.target.value);
          if (!member) return;
          setRound((n) => n + 1);
          start(async () => {
            onAssign(member);
            const r = await assignCard(slug, cardId, member.id);
            if (!r.ok) onError(r.error);
          });
        }}
        className="cursor-pointer appearance-none bg-transparent pr-3 hover:text-foreground"
      >
        <option value="" disabled>
          Assign
        </option>
        {team.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      <span aria-hidden className="pointer-events-none absolute right-0 text-[9px] opacity-60">
        ▾
      </span>
    </label>
  );
}
