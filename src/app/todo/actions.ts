"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { currentAccount } from "@/lib/auth";
import { canTakeOn, loadBoard, type BoardRow } from "@/lib/access";
import { logActivity, quote } from "@/lib/activity";
import { assignablePeople, workableBoards } from "@/lib/todos";

export type TodoResult =
  { ok: true; message?: string } | { ok: false; error: string };

/**
 * The status side of the to-do list, open to a board's admins and its
 * contributors:
 *
 *   add feedback to your list   -> acknowledged
 *   tick it off                 -> fixed
 *   untick it                   -> acknowledged
 *   take it off before finishing -> open again, unless someone else has it
 *
 * Each step checks the person still admins or contributes to the board the
 * card is on, rather than trusting whatever was true when they added it.
 */

async function boardById(boardId: string): Promise<BoardRow | null> {
  const { data } = await db
    .from("boards")
    .select("slug")
    .eq("id", boardId)
    .maybeSingle<{ slug: string }>();
  return data ? loadBoard(data.slug) : null;
}

async function workableBoard(
  boardId: string,
  userId: string,
): Promise<BoardRow | null> {
  const { data } = await db
    .from("boards")
    .select("slug")
    .eq("id", boardId)
    .maybeSingle<{ slug: string }>();
  const board = data ? await loadBoard(data.slug) : null;
  return board && (await canTakeOn(board, userId)) ? board : null;
}

/** A status change, deliberately not stamped as an edit to the wording. */
async function setStatus(cardId: string, status: string) {
  await db.from("cards").update({ status }).eq("id", cardId);
}

function refresh(boardSlug?: string) {
  revalidatePath("/todo");
  if (boardSlug) revalidatePath(`/b/${boardSlug}`, "layout");
  // The header shows how many are left.
  revalidatePath("/", "layout");
}

async function ownEntry(todoId: string, userId: string) {
  const { data } = await db
    .from("todos")
    .select("id, kind, card_id, board_id, done, title")
    .eq("id", todoId)
    .eq("user_id", userId)
    .maybeSingle<{
      id: string;
      kind: "card" | "custom";
      card_id: string | null;
      board_id: string | null;
      done: boolean;
      title: string;
    }>();
  return data;
}

export async function addCardToTodo(
  slug: string,
  cardId: string,
): Promise<TodoResult> {
  // Independent lookups, made together rather than one after another.
  const [account, board, { data: card }] = await Promise.all([
    currentAccount(),
    loadBoard(slug),
    db
      .from("cards")
      .select("id, board_id, title, status")
      .eq("id", cardId)
      .maybeSingle<{
        id: string;
        board_id: string;
        title: string;
        status: string;
      }>(),
  ]);
  if (!account) return { ok: false, error: "Sign in to keep a to-do list" };
  if (!board || !(await canTakeOn(board, account.id))) {
    return {
      ok: false,
      error:
        "Only this board's admins and contributors can take on its feedback",
    };
  }
  if (!card || card.board_id !== board.id) {
    return { ok: false, error: "Feedback not found" };
  }

  const { error } = await db.from("todos").insert({
    user_id: account.id,
    kind: "card",
    card_id: card.id,
    board_id: board.id,
    title: card.title,
  });
  // The unique index refuses a second copy, which is fine to report plainly.
  if (error) return { ok: false, error: "Already on your to-do list" };

  if (card.status !== "acknowledged") await setStatus(card.id, "acknowledged");

  await logActivity({
    boardId: board.id,
    cardId: card.id,
    action: "todo.take",
    summary: `Took on ${quote(card.title)}`,
  });
  refresh(slug);
  return { ok: true, message: "Added to your to-do list." };
}

export async function addCustomTodo(
  _prev: TodoResult | null,
  formData: FormData,
): Promise<TodoResult> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Sign in to keep a to-do list" };

  const title = String(formData.get("title") ?? "").trim();
  if (!title) return { ok: false, error: "Write what needs doing" };
  if (title.length > 300)
    return { ok: false, error: "Keep it under 300 characters" };

  // Someone else's list, when an admin hands it to one of their people.
  const forId = String(formData.get("for") ?? "").trim();
  let to: { id: string; label: string } | null = null;
  if (forId && forId !== account.id) {
    to = (await assignablePeople(account.id)).find((p) => p.id === forId) ?? null;
    if (!to) {
      return {
        ok: false,
        error: "You can only assign to people on boards or organizations you run",
      };
    }
  }

  // Filed under a board instead of Personal: one the writer works on, and,
  // when it is for someone else, one they work on too.
  const boardId = String(formData.get("board") ?? "").trim() || null;
  if (boardId) {
    const mine = (await workableBoards(account.id)).some((b) => b.id === boardId);
    const board = mine ? await boardById(boardId) : null;
    if (!board) {
      return { ok: false, error: "You can only file it under a board you work on" };
    }
    if (to && !(await canTakeOn(board, to.id))) {
      return {
        ok: false,
        error: `${to.label} does not work on ${board.name}, so it cannot be filed there for them`,
      };
    }
  }

  const { error } = await db.from("todos").insert({
    user_id: to?.id ?? account.id,
    kind: "custom",
    title,
    board_id: boardId,
    assigned_by: to ? account.id : null,
  });
  if (error) return { ok: false, error: "Could not add that" };
  if (to) {
    refresh();
    return { ok: true, message: `Assigned to ${to.label}.` };
  }

  refresh();
  return { ok: true };
}

/**
 * Take back a personal entry you gave someone. Feedback you assigned is taken
 * back from the board instead, where releasing it also reopens it.
 */
export async function cancelAssigned(todoId: string): Promise<TodoResult> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Sign in first" };

  const { data } = await db
    .from("todos")
    .delete()
    .eq("id", todoId)
    .eq("assigned_by", account.id)
    .eq("kind", "custom")
    .select("id");
  if (!data?.length) return { ok: false, error: "Not something you assigned" };

  refresh();
  return { ok: true };
}

/**
 * File one of your own personal entries under a board you work on, or back
 * under Personal.
 */
export async function fileTodo(
  todoId: string,
  boardId: string | null,
): Promise<TodoResult> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Sign in first" };

  const entry = await ownEntry(todoId, account.id);
  if (!entry || entry.kind !== "custom") {
    return { ok: false, error: "Only your own personal entries can be moved" };
  }
  if (boardId && !(await workableBoards(account.id)).some((b) => b.id === boardId)) {
    return { ok: false, error: "You can only file it under a board you work on" };
  }

  await db.from("todos").update({ board_id: boardId }).eq("id", entry.id);
  refresh();
  return { ok: true };
}

/**
 * Put one of someone's lists in the order they chose: the ids, top first.
 * Only their own entries are touched.
 */
export async function reorderTodos(ids: string[]): Promise<TodoResult> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Sign in first" };
  if (ids.length === 0 || ids.length > 500) {
    return { ok: false, error: "Nothing to reorder" };
  }

  const { data } = await db
    .from("todos")
    .select("id")
    .eq("user_id", account.id)
    .in("id", ids);
  if ((data ?? []).length !== new Set(ids).size) {
    return { ok: false, error: "That list has changed. Reload and try again." };
  }

  const results = await Promise.all(
    ids.map((id, position) =>
      db
        .from("todos")
        .update({ position })
        .eq("id", id)
        .eq("user_id", account.id),
    ),
  );
  if (results.some((r) => r.error)) {
    return { ok: false, error: "Could not save the new order" };
  }

  revalidatePath("/todo");
  return { ok: true };
}

export async function setTodoDone(
  todoId: string,
  done: boolean,
): Promise<TodoResult> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Sign in first" };

  const entry = await ownEntry(todoId, account.id);
  if (!entry) return { ok: false, error: "Not on your list" };

  // Personal notes, and feedback that has since been deleted, keep their own
  // tick.
  if (entry.kind === "custom" || !entry.card_id) {
    await db
      .from("todos")
      .update({ done, done_at: done ? new Date().toISOString() : null })
      .eq("id", entry.id);
    refresh();
    return { ok: true };
  }

  const board = entry.board_id
    ? await workableBoard(entry.board_id, account.id)
    : null;
  if (!board) {
    return {
      ok: false,
      error:
        "You are no longer an admin or contributor on that board, so its feedback cannot be marked from here.",
    };
  }

  await setStatus(entry.card_id, done ? "fixed" : "acknowledged");
  const { data: card } = await db
    .from("cards")
    .select("title")
    .eq("id", entry.card_id)
    .maybeSingle<{ title: string }>();
  await logActivity({
    boardId: board.id,
    cardId: entry.card_id,
    action: done ? "todo.done" : "todo.undone",
    summary: done
      ? `Finished ${quote(card?.title ?? "a card")} from their to-do list, marking it fixed`
      : `Unticked ${quote(card?.title ?? "a card")}, putting it back to acknowledged`,
  });
  refresh(board.slug);
  return { ok: true };
}

export async function removeTodo(todoId: string): Promise<TodoResult> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Sign in first" };

  const entry = await ownEntry(todoId, account.id);
  if (!entry) return { ok: false, error: "Not on your list" };

  await db.from("todos").delete().eq("id", entry.id);

  // Taking feedback off the list before finishing it hands it back: it goes
  // back to open, unless another admin still has it on theirs, or it has
  // moved on to fixed or won't fix in the meantime.
  let slug: string | undefined;
  if (entry.card_id && entry.board_id) {
    const board = await workableBoard(entry.board_id, account.id);
    slug = board?.slug;
    const { data: card } = await db
      .from("cards")
      .select("status")
      .eq("id", entry.card_id)
      .maybeSingle<{ status: string }>();
    const { count } = await db
      .from("todos")
      .select("id", { count: "exact", head: true })
      .eq("card_id", entry.card_id);
    if (board && card?.status === "acknowledged" && !count) {
      await setStatus(entry.card_id, "open");
    }
    if (board && card?.status === "acknowledged") {
      await logActivity({
        boardId: board.id,
        cardId: entry.card_id,
        action: "todo.drop",
        summary: count
          ? `Dropped ${quote(entry.title)} from their to-do list`
          : `Handed back ${quote(entry.title)}, reopening it`,
      });
    }
  }

  refresh(slug);
  return { ok: true };
}
