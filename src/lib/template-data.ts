import "server-only";
import { db } from "@/lib/supabase";

export type TemplateRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  owner_user_id: string | null;
  is_public: boolean;
};

export type TemplateSectionRow = {
  id: string;
  name: string;
  group_name: string | null;
  position: number;
};

const COLUMNS = "id, slug, name, description, owner_user_id, is_public";

export async function loadTemplate(id: string): Promise<TemplateRow | null> {
  // Ids arrive from URLs, so reject anything that is not shaped like one
  // before it reaches the database and comes back as a type error.
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await db
    .from("templates")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle<TemplateRow>();
  return data ?? null;
}

export async function templateSections(
  templateId: string,
): Promise<TemplateSectionRow[]> {
  const { data } = await db
    .from("template_sections")
    .select("id, name, group_name, position")
    .eq("template_id", templateId)
    .order("position");
  return (data ?? []) as TemplateSectionRow[];
}

/** Shared templates, plus the viewer's own. */
export async function visibleTemplates(
  accountId: string | null,
): Promise<TemplateRow[]> {
  const query = db.from("templates").select(COLUMNS).order("name");
  const { data } = accountId
    ? await query.or(`is_public.eq.true,owner_user_id.eq.${accountId}`)
    : await query.eq("is_public", true);
  return (data ?? []) as TemplateRow[];
}

export const canEditTemplate = (
  template: TemplateRow,
  accountId: string | null | undefined,
) => Boolean(accountId) && template.owner_user_id === accountId;

/**
 * Organizations this account administers, with their default template.
 * Board creation offers these, and only these, as places to put a new board.
 */
export async function administeredOrgs(accountId: string): Promise<
  {
    id: string;
    slug: string;
    name: string;
    default_template_id: string | null;
  }[]
> {
  const [{ data: owned }, { data: adminRows }] = await Promise.all([
    db
      .from("organizations")
      .select("id, slug, name, default_template_id")
      .eq("owner_user_id", accountId),
    db.from("org_admins").select("org_id").eq("user_id", accountId),
  ]);

  const adminIds = (adminRows ?? []).map((r) => r.org_id as string);
  const { data: viaAdmin } = adminIds.length
    ? await db
        .from("organizations")
        .select("id, slug, name, default_template_id")
        .in("id", adminIds)
    : { data: [] };

  const all = [...(owned ?? []), ...(viaAdmin ?? [])];
  const unique = new Map(all.map((o) => [o.id as string, o]));
  return [...unique.values()].sort((a, b) =>
    String(a.name).localeCompare(String(b.name)),
  ) as {
    id: string;
    slug: string;
    name: string;
    default_template_id: string | null;
  }[];
}
