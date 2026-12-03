"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { addCardToTodo } from "@/app/todo/actions";
import type { CardStatus } from "@/lib/cards";

type Taker = { label: string; days: number; you: boolean };

type CardView = { status: CardStatus; inTodo: boolean; takers: Taker[] };

/**
 * What a card shows while a change is on its way to the server: taking it on
 * or picking a new status shows straight away, and if the server refuses, it
 * falls back to what the server last said.
 */
export function useCardView(
  status: CardStatus,
  inTodo: boolean,
  takers: Taker[],
) {
  return useOptimistic<CardView, { take: true } | { status: CardStatus }>(
    { status, inTodo, takers },
    (view, change) =>
      "take" in change
        ? {
            // Taking it on marks it acknowledged, as the server does.
            status: "acknowledged",
            inTodo: true,
            takers: view.takers.some((t) => t.you)
              ? view.takers
              : [...view.takers, { label: "you", days: 0, you: true }],
          }
        : { ...view, status: change.status },
  );
}

/** Take a piece of feedback onto your own to-do list. */
export function TodoButton({
  slug,
  cardId,
  inTodo,
  onTake,
}: {
  slug: string;
  cardId: string;
  inTodo: boolean;
  /** Shows the card as taken at once, before the server answers. */
  onTake?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  if (inTodo) {
    return (
      <Link href="/todo" className="text-accent hover:underline">
        On your to-do
      </Link>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() =>
          start(async () => {
            onTake?.();
            const r = await addCardToTodo(slug, cardId);
            setError(r.ok ? null : r.error);
          })
        }
        title="Adds it to your to-do list and marks it acknowledged"
        className="hover:text-foreground"
      >
        + To-do
      </button>
      {error && <span className="text-rose-500">{error}</span>}
    </>
  );
}
