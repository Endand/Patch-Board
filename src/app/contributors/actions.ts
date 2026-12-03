"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { orgBoardIds, releaseTodos } from "@/lib/release";
import { accountsById, currentAccount, findAccount } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import {
  administers,
  administersOrg,
  contributesToOrg,
  grantFor,
  isOwner,
  loadBoard,
  type BoardRow,
} from "@/lib/access";

export type ContributorResult =
  { ok: true; message?: string } | { ok: false; error: string };

type Scope = "org" | "board";

const TABLE = { org: "org_contributors", board: "board_contributors" } as const;
const COLUMN = { org: "org_id", board: "board_id" } as const;

async function boardById(id: string): Promise<BoardRow | null> {
  const { data } = await db
    .from("boards")
    .select("slug")
    .eq("id", id)
    .maybeSingle<{ slug: string }>();
  return data ? loadBoard(data.slug) : null;
}

/** Only admins manage contributors: an org's for the org, a board's for it. */
async function mayManage(scope: Scope, ownerId: string): Promise<boolean> {
  if (scope === "org") {
    const account = await currentAccount();
    return Boolean(account && (await administersOrg(ownerId, account.id)));
  }
  const board = await boardById(ownerId);
  return Boolean(board && isOwner(await grantFor(board)));
}

export async function addContributor(
  scope: Scope,
  ownerId: string,
  _prev: ContributorResult | null,
  formData: FormData,
): Promise<ContributorResult> {
  if (scope !== "org" && scope !== "board") {
    return { ok: false, error: "Unknown owner" };
  }
  if (!(await mayManage(scope, ownerId))) {
    return { ok: false, error: "Only admins can add contributors" };
  }

  const query = String(formData.get("who") ?? "").trim();
  if (!query) return { ok: false, error: "Enter a GitHub or Discord username" };

  // Contributors need an account: the role is attached to it, and the to-do
  // list it unlocks belongs to it.
  const person = await findAccount(query);
  if (!person) {
    return {
      ok: false,
      error:
        "Nobody by that name has signed in to Patch Board yet. They need an account first.",
    };
  }

  // Being an admin already covers everything a contributor can do.
  if (scope === "org" && (await administersOrg(ownerId, person.id))) {
    return { ok: false, error: `${person.label} is already an admin here.` };
  }
  if (scope === "board") {
    const board = await boardById(ownerId);
    if (board && (await administers(board, person.id))) {
      return { ok: false, error: `${person.label} is already an admin here.` };
    }
    if (board?.org_id && (await contributesToOrg(board.org_id, person.id))) {
      return {
        ok: false,
        error: `${person.label} already contributes here through this board's organization.`,
      };
    }
  }

  const me = await currentAccount();
  const { error } = await db.from(TABLE[scope]).insert({
    [COLUMN[scope]]: ownerId,
    user_id: person.id,
    added_by: me?.id ?? null,
  });
  if (error)
    return { ok: false, error: `${person.label} is already a contributor` };

  await logActivity({
    [scope === "org" ? "orgId" : "boardId"]: ownerId,
    action: `${scope}.contributor.add`,
    summary: `Added ${person.label} as a contributor`,
  });
  revalidatePath("/", "layout");
  return {
    ok: true,
    message:
      scope === "org"
        ? `${person.label} can now work on every board in this organization.`
        : `${person.label} can now work on this board.`,
  };
}

export async function removeContributor(
  scope: Scope,
  ownerId: string,
  userId: string,
): Promise<ContributorResult> {
  if (!(await mayManage(scope, ownerId))) {
    return { ok: false, error: "Only admins can remove contributors" };
  }

  await db
    .from(TABLE[scope])
    .delete()
    .eq(COLUMN[scope], ownerId)
    .eq("user_id", userId);

  // Their unfinished feedback goes back to open for someone else to pick up.
  const label =
    (await accountsById([userId])).get(userId)?.label ?? "an account";
  await logActivity({
    [scope === "org" ? "orgId" : "boardId"]: ownerId,
    action: `${scope}.contributor.remove`,
    summary: `Removed ${label} as a contributor`,
  });
  if (scope === "org") await releaseTodos(userId, await orgBoardIds(ownerId));
  else await releaseTodos(userId, [ownerId], { fromBoard: true });
  revalidatePath("/", "layout");
  return { ok: true, message: "Removed." };
}
