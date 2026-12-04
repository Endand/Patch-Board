"use client";

import { useOptimistic } from "react";
import type { CardStatus } from "@/lib/cards";

export type Taker = { id: string; label: string; days: number; you: boolean };

type CardView = {
  status: CardStatus;
  tagId: string | null;
  inTodo: boolean;
  takers: Taker[];
  gone: boolean;
};

export type CardChange =
  | { take: true }
  | { assign: { id: string; label: string } }
  | { release: true }
  | { remove: true }
  | { status: CardStatus }
  | { tagId: string | null };

/**
 * What a card shows while a change is on its way to the server. Each change
 * shows straight away, mirroring what the server will do; if the server
 * refuses, the card falls back to what the server last said.
 */
export function useCardView(card: {
  status: CardStatus;
  tagId: string | null;
  inTodo: boolean;
  takers: Taker[];
}) {
  return useOptimistic<CardView, CardChange>(
    { ...card, gone: false },
    (view, change) => {
      if ("take" in change) {
        // Taking it on marks it acknowledged, as the server does.
        return {
          ...view,
          status: "acknowledged",
          inTodo: true,
          takers: view.takers.some((t) => t.you)
            ? view.takers
            : [...view.takers, { id: "", label: "you", days: 0, you: true }],
        };
      }
      if ("assign" in change) {
        // Handing it to someone marks it acknowledged too.
        return {
          ...view,
          status: "acknowledged",
          takers: [
            ...view.takers,
            { ...change.assign, days: 0, you: false },
          ],
        };
      }
      if ("release" in change) {
        // Taken back from everyone: reopened unless it was already finished.
        return {
          ...view,
          status: view.status === "acknowledged" ? "open" : view.status,
          inTodo: false,
          takers: [],
        };
      }
      if ("remove" in change) return { ...view, gone: true };
      if ("status" in change) return { ...view, status: change.status };
      return { ...view, tagId: change.tagId };
    },
  );
}
