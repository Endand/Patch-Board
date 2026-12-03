"use client";

import {
  useActionState,
  useOptimistic,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { GroupPicker } from "@/components/GroupPicker";
import { ClearSection } from "@/components/ClearSection";

export type SectionResult =
  { ok: true; message?: string } | { ok: false; error: string };

export type ManagedSection = {
  id: string;
  name: string;
  group_name: string | null;
  is_hidden?: boolean;
  cardCount?: number;
};

type SectionChange =
  | { id: string; move: "up" | "down" }
  | { id: string; hidden: boolean }
  | { id: string; name: string; group: string }
  | { id: string; remove: true };

type ShownSection = ManagedSection & { gone?: boolean };

/** The list as it will be once the server has made the change. */
function applyChange(
  list: ShownSection[],
  change: SectionChange,
): ShownSection[] {
  if ("move" in change) {
    const i = list.findIndex((s) => s.id === change.id);
    const j = change.move === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  }
  return list.map((s) => {
    if (s.id !== change.id) return s;
    if ("remove" in change) return { ...s, gone: true };
    if ("hidden" in change) return { ...s, is_hidden: change.hidden };
    return {
      ...s,
      name: change.name.trim() || s.name,
      group_name: change.group.trim() || null,
    };
  });
}

/**
 * What the editor does to the sections, supplied by whoever renders it.
 *
 * A board and a template are edited with exactly the same controls; only
 * where the changes land differs. The page binds its own server actions to
 * the board or template and passes them in.
 */
export type SectionActions = {
  add: (
    prev: SectionResult | null,
    formData: FormData,
  ) => Promise<SectionResult>;
  rename: (id: string, name: string, group: string) => Promise<SectionResult>;
  move: (id: string, direction: "up" | "down") => Promise<SectionResult>;
  remove: (id: string) => Promise<SectionResult>;
  /** Boards only: a template section has nothing to hide. */
  setHidden?: (id: string, hidden: boolean) => Promise<SectionResult>;
};

export function SectionManager({
  sections,
  actions,
  boardSlug,
  title = "Sections",
  description,
}: {
  sections: ManagedSection[];
  actions: SectionActions;
  /** When set, sections with feedback offer to clear it. */
  boardSlug?: string;
  title?: string;
  description?: ReactNode;
}) {
  // Moves, renames, hiding and deleting show at once; if the server refuses,
  // the list goes back to what it last said.
  const [shown, change] = useOptimistic<ShownSection[], SectionChange>(
    sections,
    applyChange,
  );
  const visible = shown.filter((s) => !s.gone);
  const groups = [
    ...new Set(visible.map((s) => s.group_name).filter(Boolean)),
  ] as string[];

  const [newGroup, setNewGroup] = useState("");
  const [addState, addAction, addPending] = useActionState<
    SectionResult | null,
    FormData
  >(async (prev, formData) => {
    const result = await actions.add(prev, formData);
    if (result.ok) setNewGroup("");
    return result;
  }, null);

  return (
    <section className="panel p-5">
      <h2 className="mb-1 text-lg font-medium">{title}</h2>
      {description && <p className="mb-4 text-sm text-muted">{description}</p>}

      <ol className="mb-5 space-y-1.5">
        {shown.map((section) => (
          <Row
            key={section.id}
            actions={actions}
            change={change}
            boardSlug={boardSlug}
            section={section}
            groups={groups}
            first={visible[0]?.id === section.id}
            last={visible.at(-1)?.id === section.id}
          />
        ))}
      </ol>

      <form action={addAction} className="border-t border-edge pt-4">
        <p className="mb-2 text-sm font-medium">Add a section</p>
        <div className="flex flex-wrap gap-2">
          <input
            name="name"
            required
            maxLength={60}
            placeholder="Section name"
            className="min-w-0 flex-1 rounded border border-edge bg-background px-3 py-2 text-sm outline-none focus:border-edge-strong"
          />
          <GroupPicker
            id="pb-add-group"
            name="group_name"
            groups={groups}
            value={newGroup}
            onChange={setNewGroup}
          />
          <button
            type="submit"
            disabled={addPending}
            className="btn-primary rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50"
          >
            {addPending ? "Adding..." : "Add"}
          </button>
        </div>
        <Note state={addState} />
      </form>
    </section>
  );
}

function Row({
  actions,
  change,
  boardSlug,
  section,
  groups,
  first,
  last,
}: {
  actions: SectionActions;
  change: (change: SectionChange) => void;
  boardSlug?: string;
  section: ShownSection;
  groups: string[];
  first: boolean;
  last: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(section.name);
  const [group, setGroup] = useState(section.group_name ?? "");
  const [confirming, setConfirming] = useState(false);
  const [state, setState] = useState<SectionResult | null>(null);
  const [, start] = useTransition();

  /** Shows the change at once, then makes it on the server. */
  const run = (shown: SectionChange, fn: () => Promise<SectionResult>) =>
    start(async () => {
      change(shown);
      setState(await fn());
    });
  const cards = section.cardCount ?? 0;
  const { setHidden } = actions;

  return (
    <li
      className={
        section.gone
          ? "hidden"
          : "rounded border border-edge bg-background px-3 py-2"
      }
    >
      {editing ? (
        <div className="flex flex-wrap gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            className="min-w-0 flex-1 rounded border border-edge bg-surface px-2 py-1 text-sm"
          />
          <GroupPicker
            id={`pb-group-${section.id}`}
            groups={groups}
            value={group}
            onChange={setGroup}
          />
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              run({ id: section.id, name, group }, async () => {
                const result = await actions.rename(section.id, name, group);
                if (!result.ok) setEditing(true);
                return result;
              });
            }}
            className="btn-primary rounded px-2 py-1 text-xs font-medium"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              setName(section.name);
              setGroup(section.group_name ?? "");
              setEditing(false);
            }}
            className="px-2 py-1 text-xs text-muted"
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {section.group_name && (
            <span className="text-xs uppercase tracking-wider text-muted">
              {section.group_name}
            </span>
          )}
          <span className={section.is_hidden ? "text-muted line-through" : ""}>
            {section.name}
          </span>
          {cards > 0 && (
            <>
              <span className="text-xs text-muted">
                {cards} {cards === 1 ? "card" : "cards"}
              </span>
              {boardSlug && (
                <ClearSection
                  slug={boardSlug}
                  sectionId={section.id}
                  sectionName={section.name}
                  count={cards}
                />
              )}
            </>
          )}

          <span className="ml-auto flex items-center gap-1 text-xs text-muted">
            <button
              type="button"
              disabled={first}
              onClick={() =>
                run({ id: section.id, move: "up" }, () =>
                  actions.move(section.id, "up"),
                )
              }
              className="rounded px-1.5 py-0.5 enabled:hover:text-foreground disabled:opacity-30"
              aria-label={`Move ${section.name} up`}
            >
              ↑
            </button>
            <button
              type="button"
              disabled={last}
              onClick={() =>
                run({ id: section.id, move: "down" }, () =>
                  actions.move(section.id, "down"),
                )
              }
              className="rounded px-1.5 py-0.5 enabled:hover:text-foreground disabled:opacity-30"
              aria-label={`Move ${section.name} down`}
            >
              ↓
            </button>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="rounded px-1.5 py-0.5 hover:text-foreground"
            >
              Rename
            </button>
            {setHidden && (
              <button
                type="button"
                onClick={() =>
                  run({ id: section.id, hidden: !section.is_hidden }, () =>
                    setHidden(section.id, !section.is_hidden),
                  )
                }
                className="rounded px-1.5 py-0.5 hover:text-foreground"
              >
                {section.is_hidden ? "Show" : "Hide"}
              </button>
            )}

            {confirming ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    run({ id: section.id, remove: true }, () =>
                      actions.remove(section.id),
                    )
                  }
                  className="rounded px-1.5 py-0.5 font-medium text-rose-500"
                >
                  {cards > 0 ? `Delete with ${cards}` : "Confirm"}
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
                Delete
              </button>
            )}
          </span>
        </div>
      )}
      <Note state={state} />
    </li>
  );
}

function Note({ state }: { state: SectionResult | null }) {
  if (!state || (state.ok && !state.message)) return null;
  return (
    <p
      className={`mt-1.5 text-xs ${state.ok ? "text-muted" : "text-rose-500"}`}
      role={state.ok ? "status" : "alert"}
    >
      {state.ok ? state.message : state.error}
    </p>
  );
}
