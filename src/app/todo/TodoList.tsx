"use client";

import Link from "next/link";
import {
  createContext,
  useActionState,
  useContext,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { CARD_TYPE_META, STATUS_LABEL } from "@/lib/cards";
import type {
  FilingBoard,
  HandedOut,
  TeamMember,
  TodoEntry,
} from "@/lib/todos";
import { fileTodo } from "./actions";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { OptimisticRow, useHideRow } from "@/components/OptimisticRow";
import {
  addCustomTodo,
  cancelAssigned,
  removeTodo,
  reorderTodos,
  setTodoDone,
  type TodoResult,
} from "./actions";

type BoardGroup = {
  key: string;
  name: string;
  slug: string | null;
  entries: TodoEntry[];
};

type OrgGroup = {
  key: string;
  name: string | null;
  slug: string | null;
  boards: BoardGroup[];
};

const left = (entries: TodoEntry[]) => entries.filter((e) => !e.done).length;

type ListChange =
  | { id: string; done: boolean }
  | { id: string; remove: true }
  | { id: string; board: FilingBoard | null }
  | { reorder: string[] };

/** The owner's order first, anything never placed after it, oldest first. */
function byQueue(a: TodoEntry, b: TodoEntry): number {
  const pa = a.position ?? Infinity;
  const pb = b.position ?? Infinity;
  if (pa !== pb) return pa < pb ? -1 : 1;
  return a.createdAt.localeCompare(b.createdAt);
}

/**
 * Ticking or removing an entry shows at once, counts included. If the server
 * refuses, the list goes back to what it last said and the reason is shown
 * above it.
 */
const ListActions = createContext<{
  apply: (change: ListChange) => void;
  fail: (error: string) => void;
  /** Boards a personal entry can be filed under. */
  boards: FilingBoard[];
}>({ apply: () => {}, fail: () => {}, boards: [] });

function applyChange(list: TodoEntry[], change: ListChange): TodoEntry[] {
  if ("reorder" in change) {
    const place = new Map(change.reorder.map((id, i) => [id, i]));
    return list
      .map((e) => (place.has(e.id) ? { ...e, position: place.get(e.id)! } : e))
      .sort(byQueue);
  }
  if ("remove" in change) return list.filter((e) => e.id !== change.id);
  if ("board" in change) {
    const b = change.board;
    return list.map((e) =>
      e.id !== change.id
        ? e
        : {
            ...e,
            boardId: b?.id ?? null,
            board: b ? { slug: b.slug, name: b.name, org: b.org } : null,
          },
    );
  }
  return list.map((e) =>
    e.id !== change.id
      ? e
      : {
          ...e,
          done: change.done,
          // Ticking feedback off marks it fixed, unticking puts it back, as
          // the server does.
          status:
            e.kind === "card" && e.card
              ? change.done
                ? "fixed"
                : "acknowledged"
              : e.status,
        },
  );
}

/**
 * Feedback grouped the way the work is: by organization, then by board, each
 * board with its own list. Boards with something left come first.
 */
function groupFeedback(entries: TodoEntry[]): OrgGroup[] {
  const boards = new Map<
    string,
    BoardGroup & { org: OrgGroup["slug"]; orgName: string | null }
  >();
  for (const e of entries) {
    const key = e.board?.slug ?? "gone";
    const group = boards.get(key) ?? {
      key,
      name: e.board?.name ?? "Boards that no longer exist",
      slug: e.board?.slug ?? null,
      entries: [],
      org: e.board?.org?.slug ?? null,
      orgName: e.board?.org?.name ?? null,
    };
    group.entries.push(e);
    boards.set(key, group);
  }

  const orgs = new Map<string, OrgGroup>();
  for (const b of boards.values()) {
    const key = b.org ?? "";
    const org = orgs.get(key) ?? {
      key,
      name: b.orgName,
      slug: b.org,
      boards: [],
    };
    org.boards.push(b);
    orgs.set(key, org);
  }

  const byWork = (a: BoardGroup, b: BoardGroup) =>
    Number(left(b.entries) > 0) - Number(left(a.entries) > 0) ||
    a.name.localeCompare(b.name);
  const groups = [...orgs.values()];
  for (const g of groups) g.boards.sort(byWork);
  // Organizations by name, with boards outside any organization last.
  return groups.sort((a, b) =>
    a.name === null ? 1 : b.name === null ? -1 : a.name.localeCompare(b.name),
  );
}

export function TodoList({
  entries: saved,
  people = [],
  handedOut = [],
  boards = [],
}: {
  entries: TodoEntry[];
  /** Boards this person works on, for filing personal entries under. */
  boards?: FilingBoard[];
  /** Who this person can hand work to: people on boards they run. */
  people?: TeamMember[];
  /** What they have handed to others, to keep track of it. */
  handedOut?: HandedOut[];
}) {
  const [entries, apply] = useOptimistic(saved, applyChange);
  const [failure, setFailure] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<TodoResult | null, FormData>(
    async (prev, formData) => {
      const result = await addCustomTodo(prev, formData);
      if (result.ok) formRef.current?.reset();
      return result;
    },
    null,
  );

  // Personal entries filed under a board sit in that board's list instead.
  const personal = entries.filter((e) => e.kind === "custom" && !e.board);
  const orgs = groupFeedback(
    entries.filter((e) => e.kind === "card" || e.board),
  );
  const anyOrg = orgs.some((o) => o.name !== null);

  return (
    <ListActions.Provider value={{ apply, fail: setFailure, boards }}>
      <div className="space-y-10">
        {failure && (
          <p
            className="rounded border border-rose-500/40 px-4 py-2 text-sm text-rose-500"
            role="alert"
          >
            {failure}
          </p>
        )}
        <section>
          <GroupHeading
            title="Personal"
            count={personal.length ? left(personal) : null}
          />
          <div className="panel overflow-hidden">
            <form
              ref={formRef}
              action={action}
              className="flex flex-wrap gap-2 border-b border-edge p-3"
            >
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
              {boards.length > 0 && (
                <label className="flex items-center gap-1.5 text-sm text-muted">
                  In
                  <BoardSelect
                    name="board"
                    boards={boards}
                    defaultValue=""
                    className="rounded border border-edge bg-background px-2 py-2 text-sm text-foreground"
                  />
                </label>
              )}
              {people.length > 0 && (
                <label className="flex items-center gap-1.5 text-sm text-muted">
                  For
                  <select
                    name="for"
                    defaultValue=""
                    className="rounded border border-edge bg-background px-2 py-2 text-sm text-foreground"
                  >
                    <option value="">Me</option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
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
              {state?.ok && state.message && (
                <p className="w-full text-sm text-muted" role="status">
                  {state.message}
                </p>
              )}
            </form>
            {personal.length === 0 ? (
              <p className="px-4 py-3 text-sm text-muted">
                {people.length > 0
                  ? "Notes to yourself, or work for someone on your boards, that is not tied to any feedback."
                  : "Notes to yourself that are not tied to any feedback."}
              </p>
            ) : (
              <EntryList entries={personal} />
            )}
          </div>
        </section>

        {orgs.length === 0 ? (
          <section>
            <GroupHeading title="Feedback" count={null} />
            <p className="panel px-4 py-6 text-center text-sm text-muted">
              Nothing taken on yet. Open any board you work on and use &quot;+
              To-do&quot; on a piece of feedback to add it here.
            </p>
          </section>
        ) : (
          orgs.map((org) => (
            <section key={org.key}>
              <GroupHeading
                title={org.name ?? (anyOrg ? "Other boards" : "Boards")}
                href={org.slug ? `/o/${org.slug}` : undefined}
                count={org.boards.reduce((n, b) => n + left(b.entries), 0)}
              />
              <div className="space-y-3">
                {org.boards.map((board) => (
                  <BoardList key={board.key} board={board} />
                ))}
              </div>
            </section>
          ))
        )}

        {handedOut.length > 0 && (
          <section>
            <GroupHeading
              title="Assigned to others"
              count={handedOut.filter((h) => !h.done).length}
            />
            <ul className="panel divide-y divide-edge overflow-hidden">
              {handedOut.map((h) => (
                <OptimisticRow
                  key={h.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm"
                >
                  <HandedOutRow item={h} />
                </OptimisticRow>
              ))}
            </ul>
          </section>
        )}
      </div>
    </ListActions.Provider>
  );
}

function GroupHeading({
  title,
  href,
  count,
}: {
  title: string;
  href?: string;
  /** What is left, or null when there is nothing in the group at all. */
  count: number | null;
}) {
  return (
    <h2 className="mb-3 flex items-baseline gap-2 text-xs font-medium uppercase tracking-widest text-muted">
      {href ? (
        <Link href={href} className="hover:text-foreground">
          {title}
        </Link>
      ) : (
        title
      )}
      {count !== null && (
        <span className="tabular-nums normal-case tracking-normal">
          {count > 0 ? `${count} left` : "all done"}
        </span>
      )}
    </h2>
  );
}

/** One board's own list: what is left, then what is done, folded away. */
function BoardList({ board }: { board: BoardGroup }) {
  const open = board.entries.filter((e) => !e.done);
  const done = board.entries.filter((e) => e.done);

  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-edge px-4 py-2.5">
        {board.slug ? (
          <Link
            href={`/b/${board.slug}`}
            className="truncate font-medium hover:underline"
          >
            {board.name}
          </Link>
        ) : (
          <span className="truncate font-medium text-muted">{board.name}</span>
        )}
        <span className="shrink-0 text-xs tabular-nums text-muted">
          {open.length > 0 ? `${open.length} left` : "All done"}
        </span>
      </div>

      {open.length > 0 && <EntryList entries={open} />}

      {done.length > 0 && (
        <details className="group border-t border-edge first:border-t-0">
          <summary className="cursor-pointer list-none px-4 py-2 text-xs text-muted hover:text-foreground">
            <span className="inline-block transition group-open:rotate-90">
              ›
            </span>{" "}
            Done {done.length}
          </summary>
          <EntryList entries={done} sortable={false} />
        </details>
      )}
    </div>
  );
}

/**
 * One list, in the order its owner chose. Entries are dragged by their grip,
 * moved with the arrow keys while the grip has focus, or with the arrows
 * shown on small screens. The new order shows at once.
 */
function EntryList({
  entries,
  sortable = true,
}: {
  entries: TodoEntry[];
  sortable?: boolean;
}) {
  const { apply, fail } = useContext(ListActions);
  const [, start] = useTransition();
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const canSort = sortable && entries.length > 1;

  const moveTo = (id: string, to: number) => {
    const ids = entries.map((e) => e.id);
    const from = ids.indexOf(id);
    if (from < 0) return;
    const target = Math.max(0, Math.min(ids.length - 1, to));
    if (target === from) return;
    ids.splice(from, 1);
    ids.splice(target, 0, id);
    start(async () => {
      fail("");
      apply({ reorder: ids });
      const r = await reorderTodos(ids);
      if (!r.ok) fail(r.error);
    });
  };

  return (
    <ul className="divide-y divide-edge" onDragLeave={() => setOver(null)}>
      {entries.map((e, i) => (
        <Entry
          key={e.id}
          entry={e}
          sort={
            canSort
              ? {
                  first: i === 0,
                  last: i === entries.length - 1,
                  dragging: dragging === e.id,
                  // A line above the row it would land before.
                  over: over === i && dragging !== null && dragging !== e.id,
                  move: (by) => moveTo(e.id, i + by),
                  dragStart: () => setDragging(e.id),
                  dragEnd: () => {
                    setDragging(null);
                    setOver(null);
                  },
                  dragOver: () => setOver(i),
                  drop: () => {
                    if (dragging) {
                      const from = entries.findIndex((x) => x.id === dragging);
                      // Dropping on a row below lands just above it.
                      moveTo(dragging, from < i ? i - 1 : i);
                    }
                    setDragging(null);
                    setOver(null);
                  },
                }
              : null
          }
        />
      ))}
      {canSort && dragging && (
        <li
          aria-hidden
          onDragOver={(ev) => {
            ev.preventDefault();
            setOver(entries.length);
          }}
          onDrop={(ev) => {
            ev.preventDefault();
            moveTo(dragging, entries.length - 1);
            setDragging(null);
            setOver(null);
          }}
          className="h-6"
          style={
            over === entries.length
              ? { boxShadow: "inset 0 2px 0 0 var(--accent)" }
              : undefined
          }
        />
      )}
    </ul>
  );
}

type SortControls = {
  first: boolean;
  last: boolean;
  dragging: boolean;
  over: boolean;
  move: (by: number) => void;
  dragStart: () => void;
  dragEnd: () => void;
  dragOver: () => void;
  drop: () => void;
};

function Entry({
  entry,
  sort = null,
}: {
  entry: TodoEntry;
  sort?: SortControls | null;
}) {
  const { apply, fail, boards } = useContext(ListActions);
  const [removing, setRemoving] = useState(false);
  const [, start] = useTransition();
  const meta = entry.card ? CARD_TYPE_META[entry.card.type] : null;
  const wontFix = entry.status === "wontfix";

  const toggle = () =>
    start(async () => {
      fail("");
      apply({ id: entry.id, done: !entry.done });
      const r = await setTodoDone(entry.id, !entry.done);
      if (!r.ok) fail(r.error);
    });

  return (
    <li
      className={`relative py-3 pl-4 pr-3 ${sort?.dragging ? "opacity-40" : ""}`}
      style={
        sort?.over ? { boxShadow: "inset 0 2px 0 0 var(--accent)" } : undefined
      }
      onDragOver={
        sort
          ? (ev) => {
              ev.preventDefault();
              sort.dragOver();
            }
          : undefined
      }
      onDrop={
        sort
          ? (ev) => {
              ev.preventDefault();
              sort.drop();
            }
          : undefined
      }
    >
      {meta && (
        <span
          aria-hidden
          className={`edge ${meta.tone} absolute inset-y-0 left-0 w-1`}
        />
      )}
      <div className="flex items-start gap-3">
        {sort && (
          <button
            type="button"
            draggable
            onDragStart={(ev) => {
              ev.dataTransfer.effectAllowed = "move";
              ev.dataTransfer.setData("text/plain", entry.id);
              const row = ev.currentTarget.closest("li");
              if (row) ev.dataTransfer.setDragImage(row, 16, 16);
              sort.dragStart();
            }}
            onDragEnd={sort.dragEnd}
            onKeyDown={(ev) => {
              if (ev.key === "ArrowUp" && !sort.first) {
                ev.preventDefault();
                sort.move(-1);
              } else if (ev.key === "ArrowDown" && !sort.last) {
                ev.preventDefault();
                sort.move(1);
              }
            }}
            aria-label={`Move "${entry.title}". Drag, or use the up and down arrow keys.`}
            title="Drag to reorder"
            className="-ml-1 mt-0.5 hidden cursor-grab select-none px-0.5 text-muted hover:text-foreground active:cursor-grabbing sm:block"
          >
            ⠿
          </button>
        )}
        <input
          id={`pb-todo-${entry.id}`}
          type="checkbox"
          checked={entry.done}
          disabled={wontFix}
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

          {entry.kind === "card" && (
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              {meta && (
                <span
                  className={`chip ${meta.tone} rounded-full px-1.5 py-0.5 text-[11px] font-medium`}
                >
                  <span aria-hidden>{meta.glyph}</span> {meta.label}
                </span>
              )}
              {entry.board && entry.section && (
                <Link
                  href={`/b/${entry.board.slug}/s/${entry.section.id}`}
                  className="hover:text-foreground hover:underline"
                >
                  {entry.section.name}
                </Link>
              )}
              {entry.status && entry.status !== "open" && (
                <span>
                  {wontFix ? "⊘ " : ""}
                  {STATUS_LABEL[entry.status]}
                </span>
              )}
              {entry.cardGone && <span>The feedback was deleted</span>}
              {entry.assignedBy && (
                <span className="text-accent">
                  Assigned by {entry.assignedBy}
                </span>
              )}
            </p>
          )}
          {entry.kind === "custom" &&
            (entry.assignedBy || boards.length > 0) && (
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                {entry.assignedBy && (
                  <span className="text-accent">
                    Assigned by {entry.assignedBy}
                  </span>
                )}
                {boards.length > 0 && (
                  <label className="inline-flex items-center gap-1">
                    <span>{entry.board ? "In" : "Move to"}</span>
                    {/* Keyed on where it is, so a move shows here at once. */}
                    <BoardSelect
                      key={entry.boardId ?? ""}
                      boards={boards}
                      defaultValue={entry.boardId ?? ""}
                      onChange={(boardId) =>
                        start(async () => {
                          fail("");
                          apply({
                            id: entry.id,
                            board:
                              boards.find((b) => b.id === boardId) ?? null,
                          });
                          const r = await fileTodo(entry.id, boardId || null);
                          if (!r.ok) fail(r.error);
                        })
                      }
                      className="cursor-pointer rounded border border-transparent bg-transparent py-0.5 hover:border-edge hover:text-foreground"
                    />
                  </label>
                )}
              </p>
            )}
        </div>
        <button
          type="button"
          onClick={() => setRemoving(true)}
          className="shrink-0 text-xs text-muted hover:text-rose-500"
          title={entry.card ? "Remove from your list" : "Delete this entry"}
        >
          {entry.card ? "Remove" : "Delete"}
        </button>
        {removing && (
          <ConfirmDialog
            title={
              entry.card ? "Remove from your to-do list?" : "Delete this entry?"
            }
            confirmLabel={entry.card ? "Remove" : "Delete"}
            onClose={() => setRemoving(false)}
            onConfirm={() =>
              start(async () => {
                fail("");
                apply({ id: entry.id, remove: true });
                const r = await removeTodo(entry.id);
                if (!r.ok) fail(r.error);
              })
            }
          >
            <p className="font-medium text-foreground">{entry.title}</p>
            <p className="mt-1">
              {entry.card && entry.status
                ? `This only takes it off your list. The feedback stays on ${entry.board?.name ?? "its board"}, marked ${STATUS_LABEL[entry.status].toLowerCase()}.`
                : "It only exists on your to-do list, so this deletes it for good."}
            </p>
          </ConfirmDialog>
        )}
        {sort && (
          // Phones cannot drag, so they get arrows instead of the grip.
          <span className="flex shrink-0 flex-col text-xs leading-none text-muted sm:hidden">
            <button
              type="button"
              disabled={sort.first}
              onClick={() => sort.move(-1)}
              aria-label={`Move "${entry.title}" up`}
              className="px-1 py-0.5 enabled:hover:text-foreground disabled:opacity-30"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={sort.last}
              onClick={() => sort.move(1)}
              aria-label={`Move "${entry.title}" down`}
              className="px-1 py-0.5 enabled:hover:text-foreground disabled:opacity-30"
            >
              ↓
            </button>
          </span>
        )}
      </div>
    </li>
  );
}

/** Something this person handed to someone else, with how it is going. */
function HandedOutRow({ item }: { item: HandedOut }) {
  const hideRow = useHideRow();
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  return (
    <>
      <span
        aria-hidden
        className={item.done ? "text-accent" : "text-muted"}
        title={item.done ? "Done" : "Not done yet"}
      >
        {item.done ? "✓" : "○"}
      </span>
      <span
        className={`min-w-0 flex-1 break-words ${item.done ? "text-muted line-through" : "font-medium"}`}
      >
        {item.title}
      </span>
      <span className="text-xs text-muted">{item.to}</span>
      {item.kind === "custom" ? (
        <button
          type="button"
          onClick={() =>
            start(async () => {
              hideRow();
              const r = await cancelAssigned(item.id);
              setError(r.ok ? null : r.error);
            })
          }
          title="Take it off their list"
          className="text-xs text-muted hover:text-rose-500"
        >
          Take back
        </button>
      ) : (
        <span className="text-xs text-muted" title="Feedback is taken back from its board with Release">
          Feedback
        </span>
      )}
      {error && <span className="w-full text-xs text-rose-500">{error}</span>}
    </>
  );
}

/** Personal, or one of the boards someone works on, grouped by organization. */
function BoardSelect({
  boards,
  name,
  defaultValue,
  onChange,
  className,
}: {
  boards: FilingBoard[];
  name?: string;
  defaultValue: string;
  onChange?: (boardId: string) => void;
  className?: string;
}) {
  const groups = new Map<string, FilingBoard[]>();
  for (const b of boards) {
    const key = b.org?.name ?? "";
    groups.set(key, [...(groups.get(key) ?? []), b]);
  }
  const anyOrg = boards.some((b) => b.org);

  return (
    <select
      name={name}
      defaultValue={defaultValue}
      onChange={onChange && ((e) => onChange(e.target.value))}
      className={className}
    >
      <option value="">Personal</option>
      {[...groups].map(([org, list]) =>
        anyOrg ? (
          <optgroup key={org} label={org || "Other boards"}>
            {list.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </optgroup>
        ) : (
          list.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))
        ),
      )}
    </select>
  );
}
