"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import {
  isCardType,
  CARD_STATUSES,
  STATUS_LABEL,
  type CardStatus,
} from "@/lib/cards";
import { tagsForBoard } from "@/lib/tags";
import type { BoardRow, FieldMode, Grant } from "@/lib/access";
import { accountsById, currentAccount } from "@/lib/auth";
import { logActivity, quote } from "@/lib/activity";
import { keepFinishedTodos } from "@/lib/release";

/** A card's current title, for writing into the activity history. */
async function titleOf(cardId: string): Promise<string> {
  const { data } = await db
    .from("cards")
    .select("title")
    .eq("id", cardId)
    .maybeSingle<{ title: string }>();
  return quote(data?.title ?? "a card");
}
import {
  canTakeOn,
  canWrite,
  grantFor,
  ipHash,
  isOwner,
  loadBoard,
  lockBoard,
  unlockBoard,
} from "@/lib/access";

export type ActionResult = { ok: true } | { ok: false; error: string };

type Authorized =
  { ok: true; board: BoardRow; grant: Grant } | { ok: false; error: string };

/** Every action re-derives the grant server side. Never trust the form. */
async function authorize(
  slug: string,
  need: "write" | "owner",
): Promise<Authorized> {
  const board = await loadBoard(slug);
  if (!board) return { ok: false, error: "Board not found" };

  const grant = await grantFor(board);
  const allowed = need === "owner" ? isOwner(grant) : canWrite(grant);
  if (!allowed) {
    return {
      ok: false,
      error:
        need === "owner"
          ? "Owner access required"
          : "This board needs a password to post on",
    };
  }
  return { ok: true, board, grant };
}

export async function submitPassword(
  slug: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const board = await loadBoard(slug);
  if (!board) return { ok: false, error: "Board not found" };

  const password = String(formData.get("password") ?? "");
  if (!password) return { ok: false, error: "Enter a password" };

  const grant = await unlockBoard(board, password);
  if (grant === "none") return { ok: false, error: "That password is wrong" };

  revalidatePath(`/b/${slug}`, "layout");
  return { ok: true };
}

export async function signOutOfBoard(slug: string) {
  const board = await loadBoard(slug);
  if (board) await lockBoard(board);
  revalidatePath(`/b/${slug}`, "layout");
}

/**
 * A tag id from a form, checked against the tags this board actually offers:
 * its organization's and its own. Null for none; false for anything else, so
 * a forged id cannot attach another board's tag.
 */
async function validTag(
  board: BoardRow,
  raw: FormDataEntryValue | null,
): Promise<string | null | false> {
  const id = String(raw ?? "");
  if (!id) return null;
  const tags = await tagsForBoard(board);
  return tags.some((t) => t.id === id) ? id : false;
}

export async function createCard(
  slug: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const auth = await authorize(slug, "write");
  if (!auth.ok) return auth;

  const sectionId = String(formData.get("section_id") ?? "");
  const type = String(formData.get("type") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const mediaUrl = String(formData.get("media_url") ?? "").trim();
  const authorName = String(formData.get("author_name") ?? "").trim();
  const authorKey = String(formData.get("author_key") ?? "").trim();

  if (!isCardType(type)) return { ok: false, error: "Pick a feedback type" };
  if (!title) return { ok: false, error: "Give it a title" };
  if (title.length > 200) return { ok: false, error: "Title is too long" };
  if (body.length > 5000) return { ok: false, error: "Body is too long" };

  if (mediaUrl && !/^https?:\/\//i.test(mediaUrl)) {
    return { ok: false, error: "Link must start with http:// or https://" };
  }

  // The board decides which optional parts of a card are required. Checked
  // here rather than only in the form, which can be bypassed.
  const rules: [FieldMode, string, string][] = [
    [auth.board.author_name_mode, authorName, "a name"],
    [auth.board.body_mode, body, "some detail"],
    [auth.board.media_url_mode, mediaUrl, "a link"],
  ];
  for (const [mode, value, label] of rules) {
    if (mode === "required" && !value) {
      return { ok: false, error: `This board asks for ${label}` };
    }
  }

  // A hidden field is never stored, even if something posts one anyway.
  const keep = (mode: FieldMode, value: string) =>
    mode === "hidden" ? "" : value;

  // The section has to belong to this board, or a forged id could post onto
  // a board the visitor has no grant for.
  const { data: section } = await db
    .from("sections")
    .select("id")
    .eq("id", sectionId)
    .eq("board_id", auth.board.id)
    .maybeSingle();
  if (!section) return { ok: false, error: "Unknown section" };

  const tagId = await validTag(auth.board, formData.get("tag_id"));
  if (tagId === false) return { ok: false, error: "Unknown tag" };

  const { error } = await db.from("cards").insert({
    board_id: auth.board.id,
    section_id: sectionId,
    tag_id: tagId,
    type,
    title,
    body: keep(auth.board.body_mode, body) || null,
    media_url: keep(auth.board.media_url_mode, mediaUrl) || null,
    author_name:
      keep(auth.board.author_name_mode, authorName).slice(0, 40) || null,
    author_key: authorKey || null,
    ip_hash: await ipHash(),
  });
  if (error) return { ok: false, error: "Could not save that, try again" };

  revalidatePath(`/b/${slug}`, "layout");
  return { ok: true };
}

/**
 * Edit a card's wording.
 *
 * Admins only. Feedback is somebody else's words, so this exists for fixing a
 * typo, tightening a vague title or trimming something that does not belong,
 * not for rewriting what a person said. The edit time is recorded and shown
 * on the card so a change is never invisible to whoever wrote it.
 */
export async function updateCard(
  slug: string,
  cardId: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const auth = await authorize(slug, "owner");
  if (!auth.ok) return auth;

  const type = String(formData.get("type") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const mediaUrl = String(formData.get("media_url") ?? "").trim();

  if (!isCardType(type)) return { ok: false, error: "Pick a feedback type" };
  if (!title) return { ok: false, error: "Give it a title" };
  if (title.length > 200) return { ok: false, error: "Title is too long" };
  if (body.length > 5000) return { ok: false, error: "Body is too long" };
  if (mediaUrl && !/^https?:\/\//i.test(mediaUrl)) {
    return { ok: false, error: "Link must start with http:// or https://" };
  }

  // The board's own rules still apply, so an edit cannot strip a field the
  // board insists on.
  const rules: [FieldMode, string, string][] = [
    [auth.board.body_mode, body, "some detail"],
    [auth.board.media_url_mode, mediaUrl, "a link"],
  ];
  for (const [mode, value, label] of rules) {
    if (mode === "required" && !value) {
      return { ok: false, error: `This board asks for ${label}` };
    }
  }

  const tagId = await validTag(auth.board, formData.get("tag_id"));
  if (tagId === false) return { ok: false, error: "Unknown tag" };

  const { error } = await db
    .from("cards")
    .update({
      type,
      title,
      body: body || null,
      media_url: mediaUrl || null,
      tag_id: tagId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", cardId)
    .eq("board_id", auth.board.id);
  if (error) return { ok: false, error: "Could not save that" };

  await logActivity({
    boardId: auth.board.id,
    cardId,
    action: "card.edit",
    summary: `Edited the wording of ${quote(title)}`,
  });
  revalidatePath(`/b/${slug}`, "layout");
  return { ok: true };
}

/**
 * Move a card to a different section of the same board.
 *
 * Feedback lands in the wrong place constantly, usually in General because
 * whoever wrote it did not know which move it belonged to. Moving it keeps
 * the votes and the wording, which reposting would lose.
 */
export async function moveCard(
  slug: string,
  cardId: string,
  sectionId: string,
): Promise<ActionResult> {
  const auth = await authorize(slug, "owner");
  if (!auth.ok) return auth;

  // The destination has to be on this board, or a forged id could fling a
  // card onto a board the admin has no rights over.
  const { data: section } = await db
    .from("sections")
    .select("id, name")
    .eq("id", sectionId)
    .eq("board_id", auth.board.id)
    .maybeSingle<{ id: string; name: string }>();
  if (!section) return { ok: false, error: "Unknown section" };

  const { error } = await db
    .from("cards")
    .update({ section_id: sectionId })
    .eq("id", cardId)
    .eq("board_id", auth.board.id);
  if (error) return { ok: false, error: "Could not move that card" };

  await logActivity({
    boardId: auth.board.id,
    cardId,
    action: "card.move",
    summary: `Moved ${await titleOf(cardId)} to ${section.name}`,
  });
  revalidatePath(`/b/${slug}`, "layout");
  return { ok: true };
}

/**
 * Remove every card on the board in one go.
 *
 * Kept separate from deleting the board because clearing a round of feedback
 * and starting again is a normal thing to want, and rebuilding 27 sections is
 * not. Sections, settings and admins all survive.
 */
export async function deleteAllCards(
  slug: string,
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const auth = await authorize(slug, "owner");
  if (!auth.ok) return auth;

  if (
    String(formData.get("confirm") ?? "")
      .trim()
      .toLowerCase() !== "delete all"
  ) {
    return { ok: false, error: 'Type "delete all" to confirm' };
  }

  const { count } = await db
    .from("cards")
    .select("id", { count: "exact", head: true })
    .eq("board_id", auth.board.id);
  if (!(await keepFinishedTodos({ board: auth.board.id }))) {
    return { ok: false, error: "Could not clear the board" };
  }
  const { error } = await db
    .from("cards")
    .delete()
    .eq("board_id", auth.board.id);
  if (error) return { ok: false, error: "Could not clear the board" };

  await logActivity({
    boardId: auth.board.id,
    action: "card.clear",
    summary: `Cleared all feedback on the board (${count ?? 0} cards)`,
  });

  revalidatePath(`/b/${slug}`, "layout");
  return { ok: true };
}

/**
 * Remove feedback that has been dealt with, out of the cards given: exactly
 * the ones the person was looking at when they confirmed. Any that are open
 * or acknowledged by now are left alone.
 *
 * To-do entries for those cards stay on people's lists, as done.
 */
export async function deleteFinishedCards(
  slug: string,
  cardIds: string[],
): Promise<ActionResult> {
  const auth = await authorize(slug, "owner");
  if (!auth.ok) return auth;
  if (cardIds.length === 0) return { ok: false, error: "Nothing to delete" };

  if (!(await keepFinishedTodos({ board: auth.board.id }))) {
    return { ok: false, error: "Could not delete those" };
  }

  const gone: CardStatus[] = [];
  let failed = false;
  // In batches, since the ids travel in the address of the request.
  for (let i = 0; i < cardIds.length && !failed; i += 100) {
    const { data, error } = await db
      .from("cards")
      .delete()
      .eq("board_id", auth.board.id)
      .in("id", cardIds.slice(i, i + 100))
      .in("status", ["fixed", "wontfix"])
      .select("status");
    if (error) failed = true;
    for (const c of data ?? []) gone.push(c.status as CardStatus);
  }

  if (gone.length > 0) {
    const parts = (["fixed", "wontfix"] as const)
      .map((s) => ({ s, n: gone.filter((g) => g === s).length }))
      .filter((p) => p.n > 0)
      .map((p) => `${p.n} ${STATUS_LABEL[p.s].toLowerCase()}`);
    await logActivity({
      boardId: auth.board.id,
      action: "card.clear",
      summary: `Deleted finished feedback (${parts.join(", ")})`,
    });
  }

  revalidatePath("/", "layout");
  return failed
    ? { ok: false, error: "Could not delete all of those" }
    : { ok: true };
}

/**
 * Remove every card in one section, leaving the rest of the board alone.
 *
 * The middle ground between deleting one card and clearing the whole board:
 * useful when a single move has been reworked and its old feedback no longer
 * describes anything real.
 */
export async function deleteSectionCards(
  slug: string,
  sectionId: string,
): Promise<ActionResult> {
  const auth = await authorize(slug, "owner");
  if (!auth.ok) return auth;

  const { data: section } = await db
    .from("sections")
    .select("id, name")
    .eq("id", sectionId)
    .eq("board_id", auth.board.id)
    .maybeSingle<{ id: string; name: string }>();
  if (!section) return { ok: false, error: "Unknown section" };

  const { count } = await db
    .from("cards")
    .select("id", { count: "exact", head: true })
    .eq("section_id", sectionId);
  if (!(await keepFinishedTodos({ section: section.id }))) {
    return { ok: false, error: "Could not clear that section" };
  }
  const { error } = await db
    .from("cards")
    .delete()
    .eq("section_id", sectionId)
    .eq("board_id", auth.board.id);
  if (error) return { ok: false, error: "Could not clear that section" };

  await logActivity({
    boardId: auth.board.id,
    action: "card.clear",
    summary: `Cleared all feedback in ${section.name} (${count ?? 0} cards)`,
  });

  revalidatePath(`/b/${slug}`, "layout");
  return { ok: true };
}

export async function deleteCard(
  slug: string,
  cardId: string,
  authorKey: string,
): Promise<ActionResult> {
  const board = await loadBoard(slug);
  if (!board) return { ok: false, error: "Board not found" };

  const grant = await grantFor(board);
  const { data: card } = await db
    .from("cards")
    .select("id, author_key, title")
    .eq("id", cardId)
    .eq("board_id", board.id)
    .maybeSingle<{ id: string; author_key: string | null; title: string }>();
  if (!card) return { ok: false, error: "Card not found" };

  // Owners may remove anything. Otherwise the browser has to present the same
  // author key the card was written with. That is forgeable, which is why it
  // only ever gates a delete the author could have done anyway.
  const mine = Boolean(authorKey) && card.author_key === authorKey;
  if (!isOwner(grant) && !mine) {
    return { ok: false, error: "That is not your card" };
  }

  if (!(await keepFinishedTodos({ card: card.id }))) {
    return { ok: false, error: "Could not delete that" };
  }
  await db.from("cards").delete().eq("id", cardId);
  await logActivity({
    boardId: board.id,
    cardId,
    action: "card.delete",
    summary: isOwner(grant)
      ? `Deleted ${quote(card.title)}`
      : `Deleted their own feedback ${quote(card.title)}`,
  });
  revalidatePath(`/b/${slug}`, "layout");
  return { ok: true };
}

/**
 * Change which tag a card carries.
 *
 * Open to admins and contributors, since sorting feedback into the right
 * bucket is part of working through it. Like a status change, it is not an
 * edit to anyone's words, so the card is not marked edited.
 */
export async function setCardTag(
  slug: string,
  cardId: string,
  tagId: string,
): Promise<ActionResult> {
  const board = await loadBoard(slug);
  if (!board) return { ok: false, error: "Board not found" };

  let allowed = isOwner(await grantFor(board));
  if (!allowed) {
    const account = await currentAccount();
    allowed = Boolean(account && (await canTakeOn(board, account.id)));
  }
  if (!allowed) {
    return { ok: false, error: "Only admins and contributors can change tags" };
  }

  const tag = await validTag(board, tagId);
  if (tag === false) return { ok: false, error: "Unknown tag" };

  await db
    .from("cards")
    .update({ tag_id: tag })
    .eq("id", cardId)
    .eq("board_id", board.id);

  const tagName = tag
    ? (await tagsForBoard(board)).find((t) => t.id === tag)?.name
    : null;
  await logActivity({
    boardId: board.id,
    cardId,
    action: "card.tag",
    summary: tagName
      ? `Tagged ${await titleOf(cardId)} #${tagName}`
      : `Took the tag off ${await titleOf(cardId)}`,
  });

  revalidatePath(`/b/${slug}`, "layout");
  return { ok: true };
}

export async function setCardStatus(
  slug: string,
  cardId: string,
  status: string,
): Promise<ActionResult> {
  const auth = await authorize(slug, "owner");
  if (!auth.ok) return auth;
  if (!CARD_STATUSES.includes(status as CardStatus)) {
    return { ok: false, error: "Unknown status" };
  }

  // Not stamped as an edit: "edited" on a card means its wording changed,
  // and marking feedback fixed is not rewriting what someone said.
  await db
    .from("cards")
    .update({ status })
    .eq("id", cardId)
    .eq("board_id", auth.board.id);

  await logActivity({
    boardId: auth.board.id,
    cardId,
    action: "card.status",
    summary: `Marked ${await titleOf(cardId)} ${STATUS_LABEL[status as CardStatus].toLowerCase()}`,
  });
  revalidatePath(`/b/${slug}`, "layout");
  return { ok: true };
}

/**
 * Take a card back from whoever has it on their to-do list, for work that
 * has stalled. Admins only. The card goes back to open so someone else can
 * pick it up; the people who had it simply no longer see it on their list.
 */
export async function releaseCard(
  slug: string,
  cardId: string,
): Promise<ActionResult> {
  const auth = await authorize(slug, "owner");
  if (!auth.ok) return auth;

  const { data: card } = await db
    .from("cards")
    .select("id, title, status")
    .eq("id", cardId)
    .eq("board_id", auth.board.id)
    .maybeSingle<{ id: string; title: string; status: CardStatus }>();
  if (!card) return { ok: false, error: "Card not found" };

  const { data: holders } = await db
    .from("todos")
    .select("user_id")
    .eq("card_id", card.id);
  const ids = (holders ?? []).map((h) => h.user_id as string);
  if (ids.length === 0) return { ok: false, error: "Nobody has this one" };

  await db.from("todos").delete().eq("card_id", card.id);
  if (card.status === "acknowledged") {
    await db.from("cards").update({ status: "open" }).eq("id", card.id);
  }

  const people = await accountsById(ids);
  const names = ids.map((id) => people.get(id)?.label ?? "an account");
  await logActivity({
    boardId: auth.board.id,
    cardId,
    action: "card.release",
    summary: `Took ${quote(card.title)} back from ${names.join(", ")} and reopened it`,
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Put a card on someone else's to-do list. Admins only, and only to people
 * who could take it on themselves: the board's admins and contributors.
 */
export async function assignCard(
  slug: string,
  cardId: string,
  userId: string,
): Promise<ActionResult> {
  const auth = await authorize(slug, "owner");
  if (!auth.ok) return auth;

  const [{ data: card }, allowed, account, people] = await Promise.all([
    db
      .from("cards")
      .select("id, title, status")
      .eq("id", cardId)
      .eq("board_id", auth.board.id)
      .maybeSingle<{ id: string; title: string; status: CardStatus }>(),
    canTakeOn(auth.board, userId),
    currentAccount(),
    accountsById([userId]),
  ]);
  if (!card) return { ok: false, error: "Card not found" };
  if (!allowed) {
    return {
      ok: false,
      error: "They are no longer an admin or contributor on this board",
    };
  }

  const { error } = await db.from("todos").insert({
    user_id: userId,
    kind: "card",
    card_id: card.id,
    board_id: auth.board.id,
    title: card.title,
    assigned_by: account?.id ?? null,
  });
  // The unique index refuses a second copy.
  if (error) return { ok: false, error: "Already on their to-do list" };

  // Handing it to someone marks it acknowledged, as taking it on does.
  if (card.status !== "acknowledged") {
    await db.from("cards").update({ status: "acknowledged" }).eq("id", card.id);
  }

  const who = people.get(userId)?.label ?? "an account";
  await logActivity({
    boardId: auth.board.id,
    cardId,
    action: "todo.assign",
    summary:
      account?.id === userId
        ? `Took on ${quote(card.title)}`
        : `Assigned ${quote(card.title)} to ${who}`,
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function toggleVote(
  slug: string,
  cardId: string,
  voterKey: string,
): Promise<ActionResult> {
  const auth = await authorize(slug, "write");
  if (!auth.ok) return auth;
  if (!voterKey) return { ok: false, error: "No voter key" };

  const { data: card } = await db
    .from("cards")
    .select("id")
    .eq("id", cardId)
    .eq("board_id", auth.board.id)
    .maybeSingle();
  if (!card) return { ok: false, error: "Card not found" };

  const { data: existing } = await db
    .from("votes")
    .select("card_id")
    .eq("card_id", cardId)
    .eq("voter_key", voterKey)
    .maybeSingle();

  if (existing) {
    await db
      .from("votes")
      .delete()
      .eq("card_id", cardId)
      .eq("voter_key", voterKey);
  } else {
    await db.from("votes").insert({ card_id: cardId, voter_key: voterKey });
  }

  revalidatePath(`/b/${slug}`, "layout");
  return { ok: true };
}
