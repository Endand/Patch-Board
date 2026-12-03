"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { hashSecret } from "@/lib/hash";
import { orgBoardIds, releaseBoardsForAll, releaseTodos } from "@/lib/release";
import { logActivity } from "@/lib/activity";
import { accountsById, currentAccount, findAccount } from "@/lib/auth";
import { visibleTemplates } from "@/lib/template-data";
import {
  administersOrg,
  loadOrg,
  lockOrg,
  unlockOrg,
  type OrgRow,
} from "@/lib/access";

export type OrgResult =
  { ok: true; message?: string } | { ok: false; error: string };

const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

// Reserved because /o/new is a real route and would shadow the board list.
const RESERVED = new Set(["new", "settings"]);

async function requireAdmin(
  slug: string,
): Promise<{ ok: true; org: OrgRow } | { ok: false; error: string }> {
  const org = await loadOrg(slug);
  if (!org) return { ok: false, error: "Organization not found" };

  const account = await currentAccount();
  if (!account || !(await administersOrg(org.id, account.id))) {
    return { ok: false, error: "Organization admin access required" };
  }
  return { ok: true, org };
}

export async function createOrg(
  _prev: OrgResult | null,
  formData: FormData,
): Promise<OrgResult> {
  const account = await currentAccount();
  if (!account)
    return { ok: false, error: "Sign in to create an organization" };

  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!name) return { ok: false, error: "Give the organization a name" };

  const slug = slugify(name);
  if (!slug || RESERVED.has(slug)) {
    return { ok: false, error: "Pick a different name" };
  }

  const { data: taken } = await db
    .from("organizations")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (taken) return { ok: false, error: `The name "${slug}" is taken` };

  const { error } = await db.from("organizations").insert({
    slug,
    name,
    description: description || null,
    owner_user_id: account.id,
    access_hash: password ? await hashSecret(password) : null,
  });
  if (error) return { ok: false, error: "Could not create that organization" };

  revalidatePath("/", "layout");
  redirect(`/o/${slug}/settings`);
}

export async function updateOrg(
  slug: string,
  _prev: OrgResult | null,
  formData: FormData,
): Promise<OrgResult> {
  const auth = await requireAdmin(slug);
  if (!auth.ok) return auth;

  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (!name) return { ok: false, error: "Give the organization a name" };

  const { error } = await db
    .from("organizations")
    .update({ name, description: description || null })
    .eq("id", auth.org.id);
  if (error) return { ok: false, error: "Could not save that" };

  await logActivity({
    orgId: auth.org.id,
    action: "org.details",
    summary:
      name !== auth.org.name
        ? `Renamed the organization from "${auth.org.name}" to "${name}"`
        : "Changed the organization's description",
  });
  revalidatePath(`/o/${slug}`, "layout");
  return { ok: true, message: "Details updated." };
}

/**
 * Set or clear the shared password.
 *
 * Clearing it does not close the boards inside: each one still answers to its
 * own visibility and password. It only removes the shortcut.
 */
export async function updateOrgPassword(
  slug: string,
  _prev: OrgResult | null,
  formData: FormData,
): Promise<OrgResult> {
  const auth = await requireAdmin(slug);
  if (!auth.ok) return auth;

  const password = String(formData.get("password") ?? "");
  const clear = formData.get("clear_password") === "on";

  if (!password && !clear) {
    return { ok: false, error: "Enter a password, or tick remove" };
  }

  const { error } = await db
    .from("organizations")
    .update({ access_hash: password ? await hashSecret(password) : null })
    .eq("id", auth.org.id);
  if (error) return { ok: false, error: "Could not save that" };

  await logActivity({
    orgId: auth.org.id,
    action: "org.password",
    summary: password
      ? auth.org.access_hash
        ? "Changed the shared password"
        : "Set a shared password"
      : "Removed the shared password",
  });
  revalidatePath(`/o/${slug}`, "layout");
  return {
    ok: true,
    message: password
      ? "Password set. It opens every board in this organization. Anyone who unlocked with an old one has to enter the new one."
      : "Password removed. Boards now answer only to their own rules.",
  };
}

export async function addOrgAdmin(
  slug: string,
  _prev: OrgResult | null,
  formData: FormData,
): Promise<OrgResult> {
  const auth = await requireAdmin(slug);
  if (!auth.ok) return auth;

  const me = await currentAccount();
  if (!me) return { ok: false, error: "Sign in first" };

  const query = String(formData.get("who") ?? "").trim();
  if (!query) return { ok: false, error: "Enter a GitHub username" };

  const invitee = await findAccount(query);
  if (!invitee) {
    return {
      ok: false,
      error: "Nobody by that name has signed in to Patch Board yet.",
    };
  }
  if (invitee.id === auth.org.owner_user_id) {
    return { ok: false, error: "That account already owns this organization" };
  }

  const { error } = await db
    .from("org_admins")
    .upsert(
      { org_id: auth.org.id, user_id: invitee.id, added_by: me.id },
      { onConflict: "org_id,user_id" },
    );
  if (error) return { ok: false, error: "Could not add that admin" };

  await logActivity({
    orgId: auth.org.id,
    action: "org.admin.add",
    summary: `Added ${invitee.label} as an admin`,
  });
  revalidatePath(`/o/${slug}`, "layout");
  return {
    ok: true,
    message: `${invitee.label} can now administer every board in this organization.`,
  };
}

export async function removeOrgAdmin(
  slug: string,
  userId: string,
): Promise<OrgResult> {
  const auth = await requireAdmin(slug);
  if (!auth.ok) return auth;

  const { error } = await db
    .from("org_admins")
    .delete()
    .eq("org_id", auth.org.id)
    .eq("user_id", userId);
  if (error) return { ok: false, error: "Could not remove that admin" };

  // Their unfinished feedback goes back to open for someone else to pick up.
  await releaseTodos(userId, await orgBoardIds(auth.org.id));
  await logActivity({
    orgId: auth.org.id,
    action: "org.admin.remove",
    summary: `Removed ${await nameOf(userId)} as an admin`,
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Admin removed." };
}

const nameOf = async (userId: string) =>
  (await accountsById([userId])).get(userId)?.label ?? "an account";

/**
 * Hand the organization to another of its admins. Only the owner can, and
 * they stay on as an admin, so nobody is locked out by accident.
 */
export async function transferOrg(
  slug: string,
  userId: string,
): Promise<OrgResult> {
  const auth = await requireAdmin(slug);
  if (!auth.ok) return auth;

  const me = await currentAccount();
  if (!me || auth.org.owner_user_id !== me.id) {
    return {
      ok: false,
      error: "Only the owner can hand the organization over",
    };
  }
  const { data: isAdmin } = await db
    .from("org_admins")
    .select("user_id")
    .eq("org_id", auth.org.id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!isAdmin) {
    return { ok: false, error: "Make them an admin first, then hand it over" };
  }

  const { error } = await db
    .from("organizations")
    .update({ owner_user_id: userId })
    .eq("id", auth.org.id)
    .eq("owner_user_id", me.id);
  if (error) return { ok: false, error: "Could not hand it over" };

  await db
    .from("org_admins")
    .delete()
    .eq("org_id", auth.org.id)
    .eq("user_id", userId);
  await db
    .from("org_admins")
    .upsert(
      { org_id: auth.org.id, user_id: me.id, added_by: userId },
      { onConflict: "org_id,user_id" },
    );

  const label = await nameOf(userId);
  await logActivity({
    orgId: auth.org.id,
    action: "org.owner",
    summary: `Handed ownership to ${label}`,
  });
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: `${label} now owns this organization. You are still an admin.`,
  };
}

/** Move a board in or out. Requires admin on the organization either way. */
export async function setBoardOrg(
  slug: string,
  boardId: string,
  join: boolean,
): Promise<OrgResult> {
  const auth = await requireAdmin(slug);
  if (!auth.ok) return auth;

  const { error } = await db
    .from("boards")
    .update({ org_id: join ? auth.org.id : null })
    .eq("id", boardId)
    // Leaving is only allowed for boards already in this organization, so an
    // admin here cannot detach a board that belongs to someone else.
    .eq(join ? "id" : "org_id", join ? boardId : auth.org.id);
  if (error) return { ok: false, error: "Could not move that board" };

  // Leaving takes the organization's admins and contributors with it. Their
  // unfinished work on this board goes back to open.
  if (!join) await releaseBoardsForAll([boardId]);

  const { data: board } = await db
    .from("boards")
    .select("name")
    .eq("id", boardId)
    .maybeSingle<{ name: string }>();
  await logActivity({
    orgId: auth.org.id,
    boardId,
    action: join ? "org.board.add" : "org.board.remove",
    summary: join
      ? `Added the board "${board?.name ?? "?"}" to ${auth.org.name}`
      : `Took the board "${board?.name ?? "?"}" out of ${auth.org.name}`,
  });
  revalidatePath("/", "layout");
  return { ok: true, message: join ? "Board added." : "Board removed." };
}

export async function submitOrgPassword(
  slug: string,
  _prev: OrgResult | null,
  formData: FormData,
): Promise<OrgResult> {
  const org = await loadOrg(slug);
  if (!org) return { ok: false, error: "Organization not found" };

  const password = String(formData.get("password") ?? "");
  if (!password) return { ok: false, error: "Enter the password" };

  const grant = await unlockOrg(org, password);
  if (grant === "none") return { ok: false, error: "That password is wrong" };

  revalidatePath(`/o/${slug}`, "layout");
  return { ok: true };
}

export async function signOutOfOrg(slug: string) {
  const org = await loadOrg(slug);
  if (org) await lockOrg(org);
  revalidatePath(`/o/${slug}`, "layout");
}

export async function deleteOrg(
  slug: string,
  _prev: OrgResult | null,
  formData: FormData,
): Promise<OrgResult> {
  const auth = await requireAdmin(slug);
  if (!auth.ok) return auth;

  const me = await currentAccount();
  if (!me || auth.org.owner_user_id !== me.id) {
    return { ok: false, error: "Only the owner can delete an organization" };
  }
  if (String(formData.get("confirm") ?? "").trim() !== auth.org.name) {
    return { ok: false, error: `Type "${auth.org.name}" to confirm` };
  }

  // Boards survive: org_id is set null rather than cascading, so they simply
  // go back to standing alone. Whoever only reached them through the
  // organization loses access, so their unfinished work is handed back.
  const boardIds = await orgBoardIds(auth.org.id);
  const { error } = await db
    .from("organizations")
    .delete()
    .eq("id", auth.org.id);
  if (error) return { ok: false, error: "Could not delete that organization" };

  await releaseBoardsForAll(boardIds);
  for (const boardId of boardIds) {
    await logActivity({
      boardId,
      action: "org.delete",
      summary: `Deleted the organization "${auth.org.name}", so this board now stands on its own`,
    });
  }
  revalidatePath("/", "layout");
  redirect("/");
}

/**
 * Choose what every new board in this organization starts from.
 *
 * The template has to be one the admin setting it can see, so a private
 * template cannot be pinned onto an organization by someone who could not
 * otherwise use it. Boards that already exist are not touched.
 */
export async function setOrgDefaultTemplate(
  slug: string,
  _prev: OrgResult | null,
  formData: FormData,
): Promise<OrgResult> {
  const auth = await requireAdmin(slug);
  if (!auth.ok) return auth;

  const me = await currentAccount();
  const templateId = String(formData.get("template_id") ?? "");

  // Keeping the current default is always allowed, even when it is another
  // admin's private template this admin could not pick themselves.
  if (templateId && templateId !== auth.org.default_template_id) {
    const visible = await visibleTemplates(me?.id ?? null);
    if (!visible.some((t) => t.id === templateId)) {
      return { ok: false, error: "Unknown template" };
    }
  }

  const { error } = await db
    .from("organizations")
    .update({ default_template_id: templateId || null })
    .eq("id", auth.org.id);
  if (error) return { ok: false, error: "Could not save that" };

  revalidatePath(`/o/${slug}`, "layout");
  revalidatePath("/new");
  return {
    ok: true,
    message: templateId
      ? "New boards in this organization will start from that template."
      : "No default. New boards pick a template as usual.",
  };
}
