"use client";

import Link from "next/link";
import { useActionState, useRef, useState, useTransition } from "react";
import { CARD_TYPE_META, STATUS_LABEL } from "@/lib/cards";
import type { TodoEntry } from "@/lib/todos";
import {
  addCustomTodo,
  removeTodo,
  setTodoDone,
  type TodoResult,
} from "./actions";

export function TodoList({ entries }: { entries: TodoEntry[] }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<TodoResult | null, FormData>(
    async (prev, formData) => {
      const result = await addCustomTodo(prev, formData);
      if (result.ok) formRef.current?.reset();
      return result;
    },
    null,
  );

  const open = entries.filter((e) => !e.done);
  const done = entries.filter((e) => e.done);

  return (
    <div className="space-y-8">
      <form ref={formRef} action={action} className="panel flex flex-wrap gap-2 p-4">
        <label className="sr-only" htmlFor="pb-todo-new">
          Add something to do
        </label>
        <input
          id="pb-todo-new"
          name="title"
          required
          maxLength={300}
          autoComplete="off"
          placeholder="Add something of your own, e.g. Record new jab footage"
          className="min-w-0 flex-1 rounded border border-edge bg-background px-3 py-2 text-sm outline-none focus:border-edge-strong"
        />
        <button
          type="submit"
          disabled={pending}
          className="btn-primary rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {pending ? "Adding..." : "Add"}
        </button>
        {state && !state.ok && (
          <p className="w-full text-sm text-rose-500" role="alert">
            {state.error}
          </p>
        )}
      </form>

      <section>
        <h2 className="mb-3 text-xs font-medium uppercase tracking-widest text-muted">
          To do <span className="tabular-nums">{open.length}</span>
        </h2>
        {open.length === 0 ? (
          <p className="text-sm text-muted">
            All clear. Add feedback from any board you run with &quot;Add to
            to-do&quot;, or add something of your own above.
          </p>
        ) : (
          <ul className="space-y-2">
            {open.map((e) => (
              <Entry key={e.id} entry={e} />
            ))}
          </ul>
        )}
      </section>

      {done.length > 0 && (
        <section>
          <h2 className="mb-3 text-xs font-medium uppercase tracking-widest text-muted">
            Done <span className="tabular-nums">{done.length}</span>
          </h2>
          <ul className="space-y-2">
            {done.map((e) => (
              <Entry key={e.id} entry={e} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Entry({ entry }: { entry: TodoEntry }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const meta = entry.card ? CARD_TYPE_META[entry.card.type] : null;
  const wontFix = entry.status === "wontfix";

  const toggle = () =>
    start(async () => {
      const r = await setTodoDone(entry.id, !entry.done);
      setError(r.ok ? null : r.error);
    });

  return (
    <li
      className={`panel relative overflow-hidden py-3 pl-4 pr-3 ${pending ? "opacity-60" : ""}`}
    >
      {meta && (
        <span
          aria-hidden
          className={`edge ${meta.tone} absolute inset-y-0 left-0 w-1`}
        />
      )}
      <div className="flex items-start gap-3">
        <input
          id={`pb-todo-${entry.id}`}
          type="checkbox"
          checked={entry.done}
          disabled={pending || wontFix}
          onChange={toggle}
          aria-label={entry.done ? "Mark as not done" : "Mark as done"}
          className="mt-1 size-4 shrink-0 accent-current"
        />
        <div className="min-w-0 flex-1">
          <label
            htmlFor={`pb-todo-${entry.id}`}
            className={`block cursor-pointer text-sm font-medium ${
              entry.done ? "text-muted line-through" : ""
            }`}
          >
            {entry.title}
          </label>

          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            {entry.kind === "custom" && <span>Personal</span>}
            {meta && (
              <span className={`chip ${meta.tone} rounded-full px-1.5 py-0.5 text-[11px] font-medium`}>
                <span aria-hidden>{meta.glyph}</span> {meta.label}
              </span>
            )}
            {entry.board && entry.section ? (
              <Link
                href={`/b/${entry.board.slug}/s/${entry.section.id}`}
                className="hover:text-foreground hover:underline"
              >
                {entry.board.name} · {entry.section.name}
              </Link>
            ) : (
              entry.board && <span>{entry.board.name}</span>
            )}
            {entry.status && entry.status !== "open" && (
              <span>
                {wontFix ? "⊘ " : ""}
                {STATUS_LABEL[entry.status]}
              </span>
            )}
            {entry.cardGone && <span>The feedback was deleted</span>}
          </p>
          {error && (
            <p className="mt-1 text-xs text-rose-500" role="alert">
              {error}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await removeTodo(entry.id);
              setError(r.ok ? null : r.error);
            })
          }
          className="shrink-0 text-xs text-muted hover:text-rose-500"
          title={
            entry.card && !entry.done
              ? "Remove from your list. The feedback goes back to open unless someone else has it."
              : "Remove from your list"
          }
        >
          Remove
        </button>
      </div>
    </li>
  );
}
