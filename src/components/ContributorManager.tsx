"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { OptimisticRow, useHideRow } from "@/components/OptimisticRow";
import type { ContributorResult } from "@/app/contributors/actions";

type Person = { id: string; label: string };

/**
 * Contributors: people who work on feedback without running the board.
 * Managed by admins only; the page renders this only for them.
 */
export function ContributorManager({
  description,
  people,
  inherited = [],
  inheritedFrom,
  add,
  remove,
  idPrefix,
}: {
  description: string;
  people: Person[];
  /** Contributors that come from the organization, managed there. */
  inherited?: Person[];
  inheritedFrom?: { name: string; href: string };
  add: (
    prev: ContributorResult | null,
    formData: FormData,
  ) => Promise<ContributorResult>;
  remove: (userId: string) => Promise<ContributorResult>;
  idPrefix: string;
}) {
  const [state, action, pending] = useActionState<
    ContributorResult | null,
    FormData
  >(async (prev, formData) => add(prev, formData), null);

  return (
    <section className="panel p-5">
      <h2 className="mb-1 text-lg font-medium">Contributors</h2>
      <p className="mb-4 text-sm text-muted">{description}</p>

      <ul className="mb-4 space-y-2">
        {people.map((p) => (
          <OptimisticRow
            key={p.id}
            className="flex flex-wrap items-center gap-2 rounded border border-edge bg-background px-3 py-2 text-sm"
          >
            <Row person={p} remove={remove} />
          </OptimisticRow>
        ))}
        {inheritedFrom &&
          inherited.map((p) => (
            <li
              key={`org-${p.id}`}
              className="flex flex-wrap items-center gap-2 rounded border border-dashed border-edge px-3 py-2 text-sm"
            >
              <span>{p.label}</span>
              <span className="rounded-full border border-edge px-1.5 py-0.5 text-[11px] text-muted">
                Via {inheritedFrom.name}
              </span>
              <Link
                href={inheritedFrom.href}
                className="ml-auto text-xs text-muted hover:text-foreground"
              >
                Manage in {inheritedFrom.name}
              </Link>
            </li>
          ))}
        {people.length === 0 && inherited.length === 0 && (
          <li className="text-sm text-muted">No contributors yet.</li>
        )}
      </ul>

      <form action={action} className="flex flex-wrap gap-2">
        <input
          id={`${idPrefix}-who`}
          name="who"
          required
          autoComplete="off"
          aria-label="Their GitHub or Discord username"
          placeholder="Their GitHub or Discord username"
          className="min-w-0 flex-1 rounded border border-edge bg-background px-3 py-2 text-sm outline-none focus:border-edge-strong"
        />
        <button
          type="submit"
          disabled={pending}
          className="btn-primary rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          {pending ? "Adding..." : "Add contributor"}
        </button>
      </form>
      {state && (
        <p
          className={`mt-2 text-sm ${state.ok ? "text-muted" : "text-rose-500"}`}
          role={state.ok ? "status" : "alert"}
        >
          {state.ok ? state.message : state.error}
        </p>
      )}
    </section>
  );
}

function Row({
  person,
  remove,
}: {
  person: Person;
  remove: (userId: string) => Promise<ContributorResult>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const hideRow = useHideRow();

  return (
    <>
      <span>{person.label}</span>
      {error && <span className="text-xs text-rose-500">{error}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            hideRow();
            const r = await remove(person.id);
            setError(r.ok ? null : r.error);
          })
        }
        className="ml-auto text-xs text-muted hover:text-rose-500"
      >
        Remove
      </button>
    </>
  );
}
