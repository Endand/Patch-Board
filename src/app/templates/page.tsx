import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { currentAccount } from "@/lib/auth";
import { visibleTemplates, type TemplateRow } from "@/lib/template-data";
import { NewTemplateForm } from "./NewTemplateForm";

export const dynamic = "force-dynamic";

export const metadata = { title: "Templates" };

export default async function TemplatesPage() {
  const account = await currentAccount();
  if (!account) redirect("/account/sign-in?next=%2Ftemplates");

  const templates = await visibleTemplates(account.id);

  const counts = new Map<string, number>();
  if (templates.length) {
    const { data } = await db
      .from("template_sections")
      .select("template_id")
      .in(
        "template_id",
        templates.map((t) => t.id),
      );
    for (const row of data ?? []) {
      const id = row.template_id as string;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }

  const mine = templates.filter((t) => t.owner_user_id === account.id);
  const shared = templates.filter((t) => t.owner_user_id !== account.id);


  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Templates</h1>
      <p className="mt-1 mb-8 text-sm text-muted">
        A template is the list of sections a new board starts with. Changing one
        only affects boards created afterwards; existing boards keep their own
        sections.
      </p>

      <section className="panel mb-10 p-5">
        <h2 className="mb-3 text-lg font-medium">New template</h2>
        <NewTemplateForm
          sources={templates.map((t) => ({ id: t.id, name: t.name }))}
        />
      </section>

      <section className="mb-10">
        <h2 className="mb-3 text-xs font-medium uppercase tracking-widest text-muted">
          Your templates
        </h2>
        <TemplateList
          items={mine}
          counts={counts}
          accountId={account.id}
          empty="None yet. Start from scratch or copy one of the shared templates."
        />
      </section>

      <section>
        <h2 className="mb-3 text-xs font-medium uppercase tracking-widest text-muted">
          Shared templates
        </h2>
        <TemplateList
          items={shared}
          counts={counts}
          accountId={account.id}
          empty="Nobody has shared a template yet."
        />
      </section>
    </main>
  );
}

function TemplateList({
  items,
  counts,
  accountId,
  empty,
}: {
  items: TemplateRow[];
  counts: Map<string, number>;
  accountId: string;
  empty: string;
}) {
  if (items.length === 0) return <p className="text-sm text-muted">{empty}</p>;

  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {items.map((t) => (
        <li key={t.id}>
          <Link
            href={`/templates/${t.id}`}
            className="panel lift flex h-full flex-col p-5"
          >
            <span className="flex items-start justify-between gap-2">
              <span className="font-medium">{t.name}</span>
              {t.is_public && t.owner_user_id === accountId && (
                <span className="rounded-full border border-edge px-1.5 py-0.5 text-[11px] text-muted">
                  Shared
                </span>
              )}
            </span>
            {t.description && (
              <span className="mt-0.5 text-sm text-muted">{t.description}</span>
            )}
            <span className="mt-4 text-xs text-muted">
              {counts.get(t.id) ?? 0} sections
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
