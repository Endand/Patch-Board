"use client";

import Link from "next/link";
import { useActionState, useState, useTransition, type ReactNode } from "react";
import {
  removeTag,
  renameTag,
  type TagResult,
} from "@/app/tags/actions";

type EditableTag = { id: string; name: string; uses?: number };

export function TagManager({
  title = "Tags",
  description,
  tags,
  inherited = [],
  inheritedFrom,
  add,
  idPrefix,
}: {
  title?: string;
  description?: ReactNode;
  tags: EditableTag[];
  /** Tags that come from elsewhere, shown for completeness but not editable. */
  inherited?: EditableTag[];
  inheritedFrom?: { name: string; href: string };
  add: (prev: TagResult | null, formData: FormData) => Promise<TagResult>;
  idPrefix: string;
}) {
  const [state, action, pending] = useActionState<TagResult | null, FormData>(
    async (prev, formData) => add(prev, formData),
    null,
  );

  return (
    <section className="panel p-5">
      <h2 className="mb-1 text-lg font-medium">{title}</h2>
      {description && <p className="mb-4 text-sm text-muted">{description}</p>}

      {inherited.length > 0 && inheritedFrom && (
        <div className="mb-4">
          <p className="mb-1.5 text-xs text-muted">
            From{" "}
            <Link href={inheritedFrom.href} className="underline underline-offset-2">
              {inheritedFrom.name}
            </Link>
            , managed there
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {inherited.map((t) => (
              <li
                key={t.id}
                className="rounded-full border border-dashed border-edge px-2.5 py-1 text-xs"
              >
                #{t.name}
                {t.uses !== undefined && (
                  <span className="ml-1.5 text-muted tabular-nums">{t.uses}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {tags.length > 0 ? (
        <ul className="mb-4 space-y-1.5">
          {tags.map((t) => (
            <TagRow key={t.id} tag={t} />
          ))}
        </ul>
      ) : (
        <p className="mb-4 text-sm text-muted">No tags of its own yet.</p>
      )}

      <form action={action} className="flex flex-wrap gap-2 border-t border-edge pt-4">
        <input
          id={`${idPrefix}-new`}
          name="name"
          required
          maxLength={30}
          placeholder="New tag, e.g. Animation"
          aria-label="New tag name"
          className="min-w-0 flex-1 rounded border border-edge bg-background px-3 py-2 text-sm outline-none focus:border-edge-strong"
        />
        <button
          type="submit"
          disabled={pending}
          className="btn-primary rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          {pending ? "Adding..." : "Add tag"}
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

function TagRow({ tag }: { tag: EditableTag }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(tag.name);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<TagResult | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<TagResult>) =>
    start(async () => setResult(await fn()));

  return (
    <li className="rounded border border-edge bg-background px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {editing ? (
          <>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={30}
              aria-label={`New name for ${tag.name}`}
              className="min-w-0 flex-1 rounded border border-edge bg-surface px-2 py-1 text-sm"
            />
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const r = await renameTag(tag.id, name);
                  if (r.ok) setEditing(false);
                  return r;
                })
              }
              className="btn-primary rounded px-2 py-1 text-xs font-medium"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setName(tag.name);
                setEditing(false);
              }}
              className="px-2 py-1 text-xs text-muted"
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <span className="font-medium">#{tag.name}</span>
            {tag.uses !== undefined && (
              <span className="text-xs text-muted tabular-nums">
                {tag.uses} {tag.uses === 1 ? "card" : "cards"}
              </span>
            )}
            <span className="ml-auto flex items-center gap-1 text-xs text-muted">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="rounded px-1.5 py-0.5 hover:text-foreground"
              >
                Rename
              </button>
              {confirming ? (
                <>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => removeTag(tag.id))}
                    className="rounded px-1.5 py-0.5 font-medium text-rose-500"
                  >
                    {tag.uses ? `Remove from ${tag.uses}` : "Confirm"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="rounded px-1.5 py-0.5"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  className="rounded px-1.5 py-0.5 hover:text-rose-500"
                >
                  Remove
                </button>
              )}
            </span>
          </>
        )}
      </div>
      {result && !result.ok && (
        <p className="mt-1.5 text-xs text-rose-500" role="alert">
          {result.error}
        </p>
      )}
    </li>
  );
}
