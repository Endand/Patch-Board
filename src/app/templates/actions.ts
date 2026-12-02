"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { currentAccount } from "@/lib/auth";
import {
  canEditTemplate,
  loadTemplate,
  templateSections,
  visibleTemplates,
  type TemplateRow,
} from "@/lib/template-data";
import { tagsFor } from "@/lib/tags";
import {
  moveOne,
  nextPosition,
  placeWithGroup,
  type SectionTable,
} from "@/lib/section-order";

export type TemplateResult =
  | { ok: true; message?: string }
  | { ok: false; error: string };

const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

const table = (templateId: string): SectionTable => ({
  table: "template_sections",
  parent: "template_id",
  parentId: templateId,
});

async function requireEditor(
  templateId: string,
): Promise<{ ok: true; template: TemplateRow } | { ok: false; error: string }> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Sign in first" };
  const template = await loadTemplate(templateId);
  if (!template) return { ok: false, error: "Template not found" };
  if (!canEditTemplate(template, account.id)) {
    return { ok: false, error: "Only the template's owner can change it" };
  }
  return { ok: true, template };
}

async function touched(templateId: string) {
  await db
    .from("templates")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", templateId);
  revalidatePath("/templates", "layout");
  // Board creation lists templates too.
  revalidatePath("/new");
}

/**
 * Make a template, empty or as a copy of one the person can see.
 *
 * Copying is how someone adapts the built in fighter template without
 * changing it for everybody else.
 */
export async function createTemplate(
  _prev: TemplateResult | null,
  formData: FormData,
): Promise<TemplateResult> {
  const account = await currentAccount();
  if (!account) return { ok: false, error: "Sign in to make a template" };

  const name = String(formData.get("name") ?? "").trim();
  const from = String(formData.get("from") ?? "");
  if (!name) return { ok: false, error: "Name the template" };
  if (name.length > 80) return { ok: false, error: "That name is too long" };

  let source: TemplateRow | undefined;
  if (from) {
    source = (await visibleTemplates(account.id)).find((t) => t.id === from);
    if (!source) return { ok: false, error: "Unknown template to copy" };
  }

  // A short suffix keeps slugs unique without asking anyone to invent one.
  const slug = `${slugify(name) || "template"}-${crypto.randomUUID().slice(0, 6)}`;
  const { data: created, error } = await db
    .from("templates")
    .insert({
      slug,
      name,
      description: source?.description ?? null,
      owner_user_id: account.id,
      is_public: false,
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !created) return { ok: false, error: "Could not create that" };

  if (source) {
    const sections = await templateSections(source.id);
    if (sections.length) {
      await db.from("template_sections").insert(
        sections.map((s, i) => ({
          template_id: created.id,
          name: s.name,
          group_name: s.group_name,
          position: i,
        })),
      );
    }

    const tags = await tagsFor("template", source.id);
    if (tags.length) {
      await db.from("tags").insert(
        tags.map((t, i) => ({
          name: t.name,
          color: t.customColor,
          template_id: created.id,
          position: i,
        })),
      );
    }
  }

  revalidatePath("/templates", "layout");
  redirect(`/templates/${created.id}`);
}

export async function updateTemplate(
  templateId: string,
  _prev: TemplateResult | null,
  formData: FormData,
): Promise<TemplateResult> {
  const auth = await requireEditor(templateId);
  if (!auth.ok) return auth;

  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (!name) return { ok: false, error: "Name the template" };

  const { error } = await db
    .from("templates")
    .update({
      name,
      description: description || null,
      is_public: formData.get("is_public") === "on",
    })
    .eq("id", templateId);
  if (error) return { ok: false, error: "Could not save that" };

  await touched(templateId);
  return { ok: true, message: "Saved." };
}

/**
 * Delete a template. Boards made from it keep their sections, since each
 * board copies them when it is created, and any organization using it as a
 * default simply has no default afterwards.
 */
export async function deleteTemplate(templateId: string) {
  const auth = await requireEditor(templateId);
  if (!auth.ok) return auth;

  await db.from("templates").delete().eq("id", templateId);
  revalidatePath("/templates", "layout");
  revalidatePath("/new");
  redirect("/templates");
}

export async function addTemplateSection(
  templateId: string,
  _prev: TemplateResult | null,
  formData: FormData,
): Promise<TemplateResult> {
  const auth = await requireEditor(templateId);
  if (!auth.ok) return auth;

  const name = String(formData.get("name") ?? "").trim();
  const group = String(formData.get("group_name") ?? "").trim();
  if (!name) return { ok: false, error: "Name the section" };
  if (name.length > 60) return { ok: false, error: "That name is too long" };

  const { data: created, error } = await db
    .from("template_sections")
    .insert({
      template_id: templateId,
      name,
      group_name: group || null,
      position: await nextPosition(table(templateId)),
    })
    .select("id")
    .single<{ id: string }>();
  if (error || !created) return { ok: false, error: "Could not add that" };

  if (group) await placeWithGroup(table(templateId), created.id, group);
  await touched(templateId);
  return { ok: true, message: `Added ${name}.` };
}

export async function renameTemplateSection(
  templateId: string,
  sectionId: string,
  name: string,
  groupName: string,
): Promise<TemplateResult> {
  const auth = await requireEditor(templateId);
  if (!auth.ok) return auth;

  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Name the section" };
  const group = groupName.trim() || null;

  const before = (await templateSections(templateId)).find(
    (s) => s.id === sectionId,
  );
  if (!before) return { ok: false, error: "Section not found" };

  await db
    .from("template_sections")
    .update({ name: trimmed, group_name: group })
    .eq("id", sectionId)
    .eq("template_id", templateId);

  // A changed group has to move too, or it becomes a second heading with the
  // same name rather than joining the existing one.
  if (before.group_name !== group) {
    await placeWithGroup(table(templateId), sectionId, group);
  }
  await touched(templateId);
  return { ok: true, message: group ? `Moved to ${group}.` : "Renamed." };
}

export async function moveTemplateSection(
  templateId: string,
  sectionId: string,
  direction: "up" | "down",
): Promise<TemplateResult> {
  const auth = await requireEditor(templateId);
  if (!auth.ok) return auth;
  await moveOne(table(templateId), sectionId, direction);
  await touched(templateId);
  return { ok: true };
}

export async function deleteTemplateSection(
  templateId: string,
  sectionId: string,
): Promise<TemplateResult> {
  const auth = await requireEditor(templateId);
  if (!auth.ok) return auth;
  await db
    .from("template_sections")
    .delete()
    .eq("id", sectionId)
    .eq("template_id", templateId);
  await touched(templateId);
  return { ok: true, message: "Removed." };
}
