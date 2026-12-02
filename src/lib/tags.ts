import "server-only";
import { db } from "@/lib/supabase";
import { tagColor } from "@/lib/tag-colors";

export type TagScope = "org" | "board" | "template";

export type Tag = {
  id: string;
  name: string;
  /** The colour to draw, chosen or automatic. */
  color: string;
  /** The admin's own choice, or null when automatic. */
  customColor: string | null;
  /** Where it was defined, so a board can show org tags as inherited. */
  scope: TagScope;
};

const SCOPE_COLUMN: Record<TagScope, "org_id" | "board_id" | "template_id"> = {
  org: "org_id",
  board: "board_id",
  template: "template_id",
};

export async function tagsFor(scope: TagScope, ownerId: string): Promise<Tag[]> {
  const { data } = await db
    .from("tags")
    .select("id, name, color")
    .eq(SCOPE_COLUMN[scope], ownerId)
    .order("position")
    .order("name");
  return (data ?? []).map((t) => ({
    id: t.id as string,
    name: t.name as string,
    color: tagColor(t.color as string | null, t.name as string),
    customColor: (t.color as string | null) ?? null,
    scope,
  }));
}

/**
 * Every tag usable on a board: its organization's first, then its own.
 * The organization's come first so boards in one organization read alike.
 */
export async function tagsForBoard(board: {
  id: string;
  org_id: string | null;
}): Promise<Tag[]> {
  const [fromOrg, own] = await Promise.all([
    board.org_id ? tagsFor("org", board.org_id) : Promise.resolve([]),
    tagsFor("board", board.id),
  ]);
  return [...fromOrg, ...own];
}

export const tagColumn = (scope: TagScope) => SCOPE_COLUMN[scope];

/** Names match regardless of case and surrounding space. */
export const sameTagName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
