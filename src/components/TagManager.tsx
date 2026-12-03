"use client";

import Link from "next/link";
import {
  useActionState,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { TagChip } from "@/components/TagChip";
import {
  removeTag,
  renameTag,
  setTagColor,
  type TagResult,
} from "@/app/tags/actions";

type EditableTag = {
  id: string;
  name: string;
  /** What is drawn now, chosen or automatic. */
  color: string;
  /** The admin's own pick, or null when automatic. */
  customColor?: string | null;
  uses?: number;
};

export function TagManager({
  title = "Tags",
  description,
  tags,
  inherited = [],
  inheritedFrom,
  inheritedEditable = false,
  add,
  idPrefix,
}: {
  title?: string;
  description?: ReactNode;
  tags: EditableTag[];
  /** Tags that come from elsewhere, shown for completeness but not editable. */
  inherited?: EditableTag[];
  inheritedFrom?: { name: string; href: string };
  /** The viewer runs the place the inherited tags come from, so may edit them here. */
  inheritedEditable?: boolean;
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
            <Link
              href={inheritedFrom.href}
              className="underline underline-offset-2"
            >
              {inheritedFrom.name}
            </Link>
            {inheritedEditable
              ? ", which you run, so changes here apply to all its boards"
              : ", managed there"}
          </p>
          {inheritedEditable ? (
            <ul className="space-y-1.5">
              {inherited.map((t) => (
                <TagRow key={t.id} tag={t} />
              ))}
            </ul>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {inherited.map((t) => (
                <li key={t.id}>
                  <TagChip name={t.name} color={t.color}>
                    {t.uses !== undefined && (
                      <span className="ml-1 text-muted tabular-nums">
                        {t.uses}
                      </span>
                    )}
                  </TagChip>
                </li>
              ))}
            </ul>
          )}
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

      <form
        action={action}
        className="flex flex-wrap gap-2 border-t border-edge pt-4"
      >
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
  const [, start] = useTransition();
  // A rename or removal shows at once, and undoes itself if refused.
  const [shown, change] = useOptimistic(
    { name: tag.name, gone: false },
    (now, c: { name: string } | { gone: true }) => ({ ...now, ...c }),
  );

  const run = (
    c: { name: string } | { gone: true },
    fn: () => Promise<TagResult>,
  ) =>
    start(async () => {
      change(c);
      setResult(await fn());
    });

  return (
    <li
      className={
        shown.gone
          ? "hidden"
          : "rounded border border-edge bg-background px-3 py-2 text-sm"
      }
    >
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
              onClick={() => {
                setEditing(false);
                run({ name: name.trim() || tag.name }, async () => {
                  const r = await renameTag(tag.id, name);
                  if (!r.ok) setEditing(true);
                  return r;
                });
              }}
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
            <ColorControl tag={tag} />
            <TagChip name={shown.name} color={tag.color} />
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
                    onClick={() =>
                      run({ gone: true }, () => removeTag(tag.id))
                    }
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

/**
 * A color swatch that opens the system picker. Dragging through a picker
 * fires a change on every step, so the save waits until the color settles
 * rather than writing dozens of times.
 */
function ColorControl({ tag }: { tag: EditableTag }) {
  const [color, setColor] = useState(tag.color);
  const [seen, setSeen] = useState(tag.color);
  if (tag.color !== seen) {
    // The saved color changed underneath (Auto, or another tab): follow it.
    setSeen(tag.color);
    setColor(tag.color);
  }
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const save = (next: string | null) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(
      async () => {
        const r = await setTagColor(tag.id, next);
        setError(r.ok ? null : r.error);
      },
      next === null ? 0 : 450,
    );
  };

  return (
    <span className="flex items-center gap-1">
      <label
        title={`Change the color of ${tag.name}`}
        className="relative flex cursor-pointer items-center gap-1.5 rounded-full border border-edge px-1.5 py-0.5 text-[11px] text-muted hover:border-edge-strong hover:text-foreground focus-within:border-edge-strong"
      >
        <span
          aria-hidden
          className="size-3.5 rounded-full border border-edge-strong"
          style={{ background: color }}
        />
        <span>Color</span>
        <span className="sr-only"> for {tag.name}</span>
        <input
          type="color"
          value={color}
          onChange={(e) => {
            setColor(e.target.value);
            save(e.target.value);
          }}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>
      {tag.customColor && (
        <button
          type="button"
          onClick={() => save(null)}
          title="Go back to the automatic color"
          className="text-[11px] text-muted hover:text-foreground"
        >
          Auto
        </button>
      )}
      {error && <span className="text-[11px] text-rose-500">{error}</span>}
    </span>
  );
}
