import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { grantForOrg, isOwner, loadOrg } from "@/lib/access";
import { accountsById, currentAccount } from "@/lib/auth";
import type { Board } from "@/lib/cards";
import { OrgSettings } from "./OrgSettings";
import { OrgDefaultTemplate } from "./OrgDefaultTemplate";
import { ContributorManager } from "@/components/ContributorManager";
import { addContributor, removeContributor } from "@/app/contributors/actions";
import { TagManager } from "@/components/TagManager";
import { addTag } from "@/app/tags/actions";
import { tagsFor } from "@/lib/tags";
import { loadTemplate, visibleTemplates } from "@/lib/template-data";
import { ContributorTable } from "@/components/ContributorTable";
import { cardFactsFor } from "@/lib/contributor-data";
import { rankContributors } from "@/lib/contributors";

export const dynamic = "force-dynamic";

export const metadata = { title: "Organization settings" };

export default async function OrgSettingsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const org = await loadOrg(slug);
  if (!org) notFound();
  if (!isOwner(await grantForOrg(org))) redirect(`/o/${slug}`);

  const me = await currentAccount();

  const [{ data: adminRows }, { data: inRows }, { data: mineRows }] =
    await Promise.all([
      db.from("org_admins").select("user_id").eq("org_id", org.id),
      db
        .from("boards")
        .select("id, slug, name, subtitle, visibility")
        .eq("org_id", org.id)
        .order("created_at"),
      // Only boards this account owns outright can be pulled in, so joining
      // an organization is always the board owner's decision.
      db
        .from("boards")
        .select("id, slug, name, subtitle, visibility, org_id")
        .eq("owner_user_id", me?.id ?? "")
        .is("org_id", null)
        .order("created_at"),
    ]);

  const boardsInOrg = (inRows ?? []) as Board[];

  // Counted per tag rather than by listing tagged cards, which would stop at
  // 1000 rows on a busy organization.
  const orgTags = await Promise.all(
    (await tagsFor("org", org.id)).map(async (t) => {
      const { count } = await db
        .from("cards")
        .select("id", { count: "exact", head: true })
        .eq("tag_id", t.id);
      return {
        id: t.id,
        name: t.name,
        color: t.color,
        customColor: t.customColor,
        uses: count ?? 0,
      };
    }),
  );

  // The current default stays selectable even if it is another admin's
  // private template, so saving the form never silently clears it.
  const choosable = await visibleTemplates(me?.id ?? null);
  const current = org.default_template_id
    ? await loadTemplate(org.default_template_id)
    : null;
  const templateChoices = [
    ...choosable,
    ...(current && !choosable.some((t) => t.id === current.id)
      ? [current]
      : []),
  ].map((t) => ({ id: t.id, name: t.name }));
  const contributors = rankContributors(
    await cardFactsFor(boardsInOrg.map((b) => b.id)),
  );

  const adminIds = (adminRows ?? []).map((r) => r.user_id as string);
  const people = await accountsById(
    org.owner_user_id ? [org.owner_user_id, ...adminIds] : adminIds,
  );
  const label = (id: string) => people.get(id)?.label ?? "Unknown account";

  const { data: contribRows } = await db
    .from("org_contributors")
    .select("user_id")
    .eq("org_id", org.id);
  const contribIds = (contribRows ?? []).map((r) => r.user_id as string);
  const contribLabels = await accountsById(contribIds);

  const admins = [
    ...(org.owner_user_id
      ? [
          {
            id: org.owner_user_id,
            label: label(org.owner_user_id),
            primary: true,
          },
        ]
      : []),
    ...adminIds.map((id) => ({ id, label: label(id), primary: false })),
  ];

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <Link
        href={`/o/${slug}`}
        className="text-sm text-muted hover:text-foreground"
      >
        &larr; {org.name}
      </Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">
        Organization settings
      </h1>
      <p className="mt-1 mb-8 text-sm text-muted">
        Everything here applies to all {(inRows ?? []).length} boards inside.
      </p>

      <OrgSettings
        slug={slug}
        name={org.name}
        description={org.description}
        hasPassword={Boolean(org.access_hash)}
        admins={admins}
        currentUserId={me?.id ?? null}
        boardsIn={(inRows ?? []) as Board[]}
        boardsAvailable={(mineRows ?? []) as Board[]}
      />

      <div className="mt-10">
        <ContributorManager
          idPrefix="pb-org-contrib"
          description={`People who work on feedback across every board in ${org.name} without running it. They can see and post on its boards, private ones included, and take feedback onto their to-do list. They cannot change settings or moderate. They need an account.`}
          people={contribIds.map((id) => ({
            id,
            label: contribLabels.get(id)?.label ?? "Unknown account",
          }))}
          add={addContributor.bind(null, "org", org.id)}
          remove={removeContributor.bind(null, "org", org.id)}
        />
      </div>

      <div className="mt-10">
        <TagManager
          idPrefix="pb-org-tags"
          description={`Available on every board in ${org.name}. A board can add its own on top in its settings.`}
          tags={orgTags}
          add={addTag.bind(null, "org", org.id)}
        />
      </div>

      <div className="mt-10">
        <OrgDefaultTemplate
          slug={slug}
          current={org.default_template_id}
          templates={templateChoices}
        />
      </div>

      <section className="mt-12">
        <h2 className="mb-1 text-lg font-medium">Feedback givers</h2>
        <p className="mb-4 text-sm text-muted">
          Feedback added up across all {boardsInOrg.length}{" "}
          {boardsInOrg.length === 1 ? "board" : "boards"} in {org.name},
          counting the cards that exist now. The same name on two boards counts
          as one person.
        </p>
        <div className="panel p-5">
          <ContributorTable
            contributors={contributors}
            showBoards
            idPrefix="pb-org-rank"
          />
        </div>
      </section>
    </main>
  );
}
