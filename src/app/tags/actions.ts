"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { currentAccount } from "@/lib/auth";
import { administersOrg, grantFor, isOwner, loadBoard } from "@/lib/access";
import { canEditTemplate, loadTemplate } from "@/lib/template-data";
import { sameTagName, tagColumn, tagsFor, type TagScope } from "@/lib/tags";
import { isHexColor } from "@/lib/tag-colors";
import { logActivity } from "@/lib/activity";

export type TagResult =
  { ok: true; message?: string } | { ok: false; error: string };

const SCOPES: TagScope[] = ["org", "board", "template"];

/**
 * Who may change tags depends on whose they are: organization admins for an
 * organization's, board admins for a board's, the owner for a template's.
 */
async function mayEdit(scope: TagScope, ownerId: string): Promise<boolean> {
  // Organizations and templates belong to accounts. A board can also be run
  // without one, through its owner secret, so it uses the same grant as every
  // other board setting rather than demanding a sign in first.
  if (scope === "org" || scope === "template") {
    const account = await currentAccount();
    if (!account) return false;
    if (scope === "org") return administersOrg(ownerId, account.id);
    const template = await loadTemplate(ownerId);
    return Boolean(template && canEditTemplate(template, account.id));
  }

  const { data } = await db
    .from("boards")
    .select("slug")
    .eq("id", ownerId)
    .maybeSingle<{ slug: string }>();
  const board = data ? await loadBoard(data.slug) : null;
  return Boolean(board && isOwner(await grantFor(board)));
}

async function ownerOf(tagId: string) {
  const { data } = await db
    .from("tags")
    .select("id, name, org_id, board_id, template_id")
    .eq("id", tagId)
    .maybeSingle<{
      id: string;
      name: string;
      org_id: string | null;
      board_id: string | null;
      template_id: string | null;
    }>();
  if (!data) return null;
  const scope: TagScope = data.org_id
    ? "org"
    : data.board_id
      ? "board"
      : "template";
  return {
    tag: data,
    scope,
    ownerId: (data.org_id ?? data.board_id ?? data.template_id)!,
  };
}

/** A board tag may not shadow one its organization already provides. */
async function clashesWithOrg(scope: TagScope, ownerId: string, name: string) {
  if (scope !== "board") return null;
  const { data: board } = await db
    .from("boards")
    .select("org_id")
    .eq("id", ownerId)
    .maybeSingle<{ org_id: string | null }>();
  if (!board?.org_id) return null;
  const orgTags = await tagsFor("org", board.org_id);
  return orgTags.find((t) => sameTagName(t.name, name)) ?? null;
}

/** Tags on templates are not part of any board's history. */
async function logTag(
  scope: TagScope,
  ownerId: string,
  action: string,
  summary: string,
) {
  if (scope === "template") return;
  await logActivity({
    [scope === "org" ? "orgId" : "boardId"]: ownerId,
    action,
    summary,
  });
}

export async function addTag(
  scope: TagScope,
  ownerId: string,
  _prev: TagResult | null,
  formData: FormData,
): Promise<TagResult> {
  if (!SCOPES.includes(scope)) return { ok: false, error: "Unknown owner" };
  if (!(await mayEdit(scope, ownerId))) {
    return { ok: false, error: "You cannot change these tags" };
  }

  const name = String(formData.get("name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!name) return { ok: false, error: "Name the tag" };
  if (name.length > 30) return { ok: false, error: "Keep it to 30 characters" };

  if (await clashesWithOrg(scope, ownerId, name)) {
    return {
      ok: false,
      error: `This board's organization already has a "${name}" tag, so it is available here already.`,
    };
  }

  const existing = await tagsFor(scope, ownerId);
  if (existing.some((t) => sameTagName(t.name, name))) {
    return { ok: false, error: `There is already a "${name}" tag` };
  }

  const { error } = await db.from("tags").insert({
    name,
    [tagColumn(scope)]: ownerId,
    position: existing.length,
  });
  if (error) return { ok: false, error: "Could not add that tag" };

  await logTag(scope, ownerId, "tag.add", `Added the tag #${name}`);
  revalidatePath("/", "layout");
  return { ok: true, message: `Added ${name}.` };
}

export async function renameTag(
  tagId: string,
  name: string,
): Promise<TagResult> {
  const found = await ownerOf(tagId);
  if (!found) return { ok: false, error: "Tag not found" };
  if (!(await mayEdit(found.scope, found.ownerId))) {
    return { ok: false, error: "You cannot change these tags" };
  }

  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) return { ok: false, error: "Name the tag" };
  if (clean.length > 30)
    return { ok: false, error: "Keep it to 30 characters" };

  const siblings = await tagsFor(found.scope, found.ownerId);
  if (siblings.some((t) => t.id !== tagId && sameTagName(t.name, clean))) {
    return { ok: false, error: `There is already a "${clean}" tag` };
  }
  if (await clashesWithOrg(found.scope, found.ownerId, clean)) {
    return {
      ok: false,
      error: `The organization already has a "${clean}" tag`,
    };
  }

  // Renaming keeps every card's tag, since cards point at the tag itself.
  await db.from("tags").update({ name: clean }).eq("id", tagId);
  if (clean !== found.tag.name) {
    await logTag(
      found.scope,
      found.ownerId,
      "tag.rename",
      `Renamed the tag #${found.tag.name} to #${clean}`,
    );
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Renamed." };
}

/** Set a tag's color, or null to go back to the automatic one. */
export async function setTagColor(
  tagId: string,
  color: string | null,
): Promise<TagResult> {
  const found = await ownerOf(tagId);
  if (!found) return { ok: false, error: "Tag not found" };
  if (!(await mayEdit(found.scope, found.ownerId))) {
    return { ok: false, error: "You cannot change these tags" };
  }
  if (color !== null && !isHexColor(color)) {
    return { ok: false, error: "Not a color" };
  }

  await db.from("tags").update({ color }).eq("id", tagId);
  await logTag(
    found.scope,
    found.ownerId,
    "tag.color",
    color
      ? `Changed the color of #${found.tag.name}`
      : `Set #${found.tag.name} back to its automatic color`,
  );
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Removes the tag. Cards that had it keep their feedback and lose the tag. */
export async function removeTag(tagId: string): Promise<TagResult> {
  const found = await ownerOf(tagId);
  if (!found) return { ok: false, error: "Tag not found" };
  if (!(await mayEdit(found.scope, found.ownerId))) {
    return { ok: false, error: "You cannot change these tags" };
  }

  await db.from("tags").delete().eq("id", tagId);
  await logTag(
    found.scope,
    found.ownerId,
    "tag.remove",
    `Removed the tag #${found.tag.name}`,
  );
  revalidatePath("/", "layout");
  return { ok: true, message: `Removed ${found.tag.name}.` };
}
