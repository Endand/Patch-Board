import "server-only";
import { after } from "next/server";
import { db } from "@/lib/supabase";
import { accountsById, currentAccount } from "@/lib/auth";

/**
 * The activity history: who did what to a board or an organization.
 *
 * Each entry carries a summary written at the time ("Marked "Jab is slow"
 * fixed"), so it reads correctly even after the card or tag it mentions is
 * gone. Recording never blocks or delays the action itself: if it fails, the
 * change still happened and only the note of it is lost.
 */
export async function logActivity(entry: {
  boardId?: string | null;
  orgId?: string | null;
  action: string;
  summary: string;
  cardId?: string | null;
}) {
  if (!entry.boardId && !entry.orgId) return;
  // Written once the response has gone out, so it never slows the action.
  after(async () => {
    try {
      const account = await currentAccount();
      await db.from("activity").insert({
        board_id: entry.boardId ?? null,
        org_id: entry.orgId ?? null,
        actor_id: account?.id ?? null,
        action: entry.action,
        summary: entry.summary.slice(0, 500),
        card_id: entry.cardId ?? null,
      });
    } catch {
      // The history is a record, not a gate.
    }
  });
}

/** A card's title, shortened and quoted, for writing into a summary. */
export const quote = (title: string) =>
  `"${title.length > 60 ? `${title.slice(0, 57)}...` : title}"`;

/** The moment a page is drawn, for measuring "3 min ago" against. */
export const renderedAt = () => Date.now();

export type ActivityEntry = {
  id: number;
  action: string;
  summary: string;
  actor: string;
  boardName: string | null;
  boardSlug: string | null;
  createdAt: string;
};

/**
 * The latest entries for a board, or for an organization together with every
 * board in it.
 */
export async function loadActivity(
  scope: { boardId: string } | { orgId: string; boardIds: string[] },
  limit = 200,
): Promise<ActivityEntry[]> {
  let query = db
    .from("activity")
    .select("id, board_id, action, summary, actor_id, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);

  if ("boardId" in scope) {
    query = query.eq("board_id", scope.boardId);
  } else {
    const parts = [`org_id.eq.${scope.orgId}`];
    if (scope.boardIds.length)
      parts.push(`board_id.in.(${scope.boardIds.join(",")})`);
    query = query.or(parts.join(","));
  }

  const { data, error } = await query;
  if (error || !data) return [];

  const rows = data as {
    id: number;
    board_id: string | null;
    action: string;
    summary: string;
    actor_id: string | null;
    created_at: string;
  }[];

  const people = await accountsById([
    ...new Set(rows.map((r) => r.actor_id).filter((x): x is string => !!x)),
  ]);
  const boardIds = [
    ...new Set(rows.map((r) => r.board_id).filter((x): x is string => !!x)),
  ];
  const { data: boards } =
    "orgId" in scope && boardIds.length
      ? await db.from("boards").select("id, slug, name").in("id", boardIds)
      : { data: [] };
  const byId = new Map(
    (boards ?? []).map((b) => [
      b.id as string,
      b as { slug: string; name: string },
    ]),
  );

  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    summary: r.summary,
    // Board owners can still act through the owner secret without an
    // account, which leaves nobody to name.
    actor: r.actor_id
      ? (people.get(r.actor_id)?.label ?? "A deleted account")
      : "Someone without an account",
    boardName: r.board_id ? (byId.get(r.board_id)?.name ?? null) : null,
    boardSlug: r.board_id ? (byId.get(r.board_id)?.slug ?? null) : null,
    createdAt: r.created_at,
  }));
}
