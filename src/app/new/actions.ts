"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { hashSecret } from "@/lib/hash";
import { currentAccount } from "@/lib/auth";
import { administersOrg, loadOrg } from "@/lib/access";
import { visibleTemplates } from "@/lib/template-data";
import { sameTagName, tagsFor } from "@/lib/tags";

export type CreateResult =
  | { ok: true; slug: string; ownerSecret: string }
  | { ok: false; error: string };

const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

export async function createBoard(
  _prev: CreateResult | null,
  formData: FormData,
): Promise<CreateResult> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Sign in to create a board" };

  const name = String(formData.get("name") ?? "").trim();
  const subtitle = String(formData.get("subtitle") ?? "").trim();
  const templateId = String(formData.get("template") ?? "");
  const orgSlug = String(formData.get("org") ?? "");
  const visibility = String(formData.get("visibility") ?? "public");
  const password = String(formData.get("password") ?? "");

  if (!name) return { ok: false, error: "Give the board a name" };

  const slug = slugify(name);
  if (!slug) return { ok: false, error: "That name has no usable characters" };

  if (visibility !== "public" && !password) {
    return { ok: false, error: "A password is required for this visibility" };
  }
  if (!["public", "protected", "private"].includes(visibility)) {
    return { ok: false, error: "Unknown visibility" };
  }

  const { data: existing } = await db
    .from("boards")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (existing) return { ok: false, error: `The slug "${slug}" is taken` };

  // Only into an organization this person runs; otherwise anyone could drop
  // boards into an organization they have nothing to do with.
  let org = null;
  if (orgSlug) {
    org = await loadOrg(orgSlug);
    if (!org || !(await administersOrg(org.id, account.id))) {
      return { ok: false, error: "You do not run that organization" };
    }
  }

  // Any template they can see, or the default of the organization the board
  // is going into, which may be another admin's private one.
  const allowed =
    (org && org.default_template_id === templateId) ||
    (await visibleTemplates(account.id)).some((t) => t.id === templateId);
  if (!allowed) return { ok: false, error: "Unknown template" };
  const template = { id: templateId };

  const { data: templateSections } = await db
    .from("template_sections")
    .select("group_name, name, position")
    .eq("template_id", template.id)
    .order("position");

  // The board belongs to the account, so this is a recovery code rather than
  // the way in. Shown once and never stored in plain text.
  const ownerSecret = crypto.randomUUID().slice(0, 8);

  const { data: board, error } = await db
    .from("boards")
    .insert({
      slug,
      name,
      subtitle: subtitle || null,
      template_id: template.id,
      visibility,
      access_hash: password ? await hashSecret(password) : null,
      owner_hash: await hashSecret(ownerSecret),
      owner_user_id: account.id,
      org_id: org?.id ?? null,
      // Feedback needs a name by default, so it can be followed up and
      // credited. Admins can relax it in the board's settings.
      author_name_mode: "required",
    })
    .select("id")
    .single<{ id: string }>();

  if (error || !board) {
    return { ok: false, error: "Could not create that board" };
  }

  if (templateSections?.length) {
    await db.from("sections").insert(
      // Renumbered rather than copied, so gaps left by sections deleted from
      // the template do not carry over to every board made from it.
      templateSections.map((s, i) => ({
        board_id: board.id,
        group_name: s.group_name,
        name: s.name,
        position: i,
      })),
    );
  }

  // The template's tags become the board's own, except where the
  // organization already provides one by that name: a second "Code" beside
  // the organization's would split the same feedback across two tags.
  const fromTemplate = await tagsFor("template", template.id);
  const fromOrg = org ? await tagsFor("org", org.id) : [];
  const toCopy = fromTemplate.filter(
    (t) => !fromOrg.some((o) => sameTagName(o.name, t.name)),
  );
  if (toCopy.length) {
    await db.from("tags").insert(
      toCopy.map((t, i) => ({
        name: t.name,
        color: t.customColor,
        board_id: board.id,
        position: i,
      })),
    );
  }

  revalidatePath("/");
  return { ok: true, slug, ownerSecret };
}
