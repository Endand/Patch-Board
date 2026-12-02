"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { addCardToTodo } from "@/app/todo/actions";

/** Take a piece of feedback onto your own to-do list. */
export function TodoButton({
  slug,
  cardId,
  inTodo,
}: {
  slug: string;
  cardId: string;
  inTodo: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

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
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await addCardToTodo(slug, cardId);
            setError(r.ok ? null : r.error);
          })
        }
        title="Adds it to your to-do list and marks it acknowledged"
        className="hover:text-foreground disabled:opacity-50"
      >
        {pending ? "Adding..." : "+ To-do"}
      </button>
      {error && <span className="text-rose-500">{error}</span>}
    </>
  );
}
