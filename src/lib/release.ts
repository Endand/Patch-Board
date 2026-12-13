import "server-only";
import { db } from "@/lib/supabase";
import { canTakeOn, loadBoard } from "@/lib/access";

/**
 * Hand back someone's unfinished work after they lose a role.
 *
 * Removed from an organization: for every board in it where they can no
 * longer take on feedback, their unfinished feedback entries come off their to-do list and the cards
 * go back to open, unless someone else still has them on their list. Finished
 * work stays finished, and their personal notes are left alone. A board they
 * still work on through another role is left as it is.
 *
 * Removed from one board (`fromBoard`): the same happens on that board even
 * if the organization still gives them access, since being taken off the
 * board is a decision about that board's work.
 *
 * Returns the slugs of the boards that changed, for revalidating.
 */
export async function releaseTodos(
  userId: string,
  boardIds: string[],
  { fromBoard = false }: { fromBoard?: boolean } = {},
): Promise<string[]> {
  if (boardIds.length === 0) return [];

  const { data: entries } = await db
    .from("todos")
    .select("id, card_id, board_id")
    .eq("user_id", userId)
    .eq("kind", "card")
    .in("board_id", boardIds);
  if (!entries?.length) return [];

  const touched = new Set(entries.map((e) => e.board_id as string));
  const released: string[] = [];
  const releasedIds = new Set<string>();
  for (const boardId of touched) {
    const { data: row } = await db
      .from("boards")
      .select("slug")
      .eq("id", boardId)
      .maybeSingle<{ slug: string }>();
    const board = row ? await loadBoard(row.slug) : null;
    if (!board) continue;
    if (!fromBoard && (await canTakeOn(board, userId))) continue;
    released.push(board.slug);
    releasedIds.add(boardId);
  }
  if (releasedIds.size === 0) return [];

  const mine = entries.filter((e) => releasedIds.has(e.board_id as string));
  const cardIds = mine.map((e) => e.card_id).filter(Boolean) as string[];
  const { data: cards } = await db
    .from("cards")
    .select("id, status")
    .in(
      "id",
      cardIds.length ? cardIds : ["00000000-0000-0000-0000-000000000000"],
    );
  const status = new Map(
    (cards ?? []).map((c) => [c.id as string, c.status as string]),
  );

  const unfinished = mine.filter((e) => {
    const s = e.card_id ? status.get(e.card_id) : undefined;
    return s !== "fixed" && s !== "wontfix";
  });
  if (unfinished.length === 0) return released;

  await db
    .from("todos")
    .delete()
    .in(
      "id",
      unfinished.map((e) => e.id),
    );

  for (const e of unfinished) {
    if (!e.card_id || status.get(e.card_id) !== "acknowledged") continue;
    const { count } = await db
      .from("todos")
      .select("id", { count: "exact", head: true })
      .eq("card_id", e.card_id);
    if (!count)
      await db.from("cards").update({ status: "open" }).eq("id", e.card_id);
  }
  return released;
}

/**
 * Call before deleting cards. A to-do entry reads as done from its card's
 * status, so finished work would come back as unfinished once the card is
 * gone. This writes how things stand onto the entries themselves first.
 *
 * Returns false if it could not, in which case the cards should be left.
 */
export async function keepFinishedTodos(
  where: { board: string } | { section: string } | { card: string },
): Promise<boolean> {
  const [column, id] =
    "board" in where
      ? ["cards.board_id", where.board]
      : "section" in where
        ? ["cards.section_id", where.section]
        : ["cards.id", where.card];
  const { data, error } = await db
    .from("todos")
    .select("id, done, cards!inner(status)")
    .eq(column, id)
    .overrideTypes<
      { id: string; done: boolean; cards: { status: string } }[],
      { merge: false }
    >();
  if (error) return false;

  for (const done of [true, false]) {
    const ids = (data ?? [])
      .filter((e) => {
        const finished = ["fixed", "wontfix"].includes(e.cards.status);
        return finished === done && e.done !== done;
      })
      .map((e) => e.id);
    for (let i = 0; i < ids.length; i += 100) {
      const { error: failed } = await db
        .from("todos")
        .update({ done, done_at: done ? new Date().toISOString() : null })
        .in("id", ids.slice(i, i + 100));
      if (failed) return false;
    }
  }
  return true;
}

/** Every board in an organization, for releasing work across all of them. */
export async function orgBoardIds(orgId: string): Promise<string[]> {
  const { data } = await db.from("boards").select("id").eq("org_id", orgId);
  return (data ?? []).map((b) => b.id as string);
}

/**
 * Re-check everyone holding work on these boards, after something changed
 * who can reach them (a board leaving an organization, or the organization
 * being deleted). Anyone who lost access gets their unfinished work handed
 * back, exactly as if they had been removed.
 */
export async function releaseBoardsForAll(boardIds: string[]) {
  if (boardIds.length === 0) return;
  const { data } = await db
    .from("todos")
    .select("user_id")
    .eq("kind", "card")
    .in("board_id", boardIds);
  const people = new Set((data ?? []).map((r) => r.user_id as string));
  for (const userId of people) await releaseTodos(userId, boardIds);
}
