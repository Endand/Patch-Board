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
import { ActivityList } from "@/components/ActivityList";
import { loadActivity, renderedAt } from "@/lib/activity";
import {
  SettingsTabs,
  pickTab,
  type SettingsTab,
} from "@/components/SettingsTabs";

export const dynamic = "force-dynamic";

export const metadata = { title: "Organization settings" };

export default async function OrgSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { slug } = await params;
  const { tab: asked } = await searchParams;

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

  const tabs: SettingsTab[] = [
    {
      id: "general",
      label: "General",
      hint: "Name, the shared password, and the template new boards start from.",
    },
    {
      id: "people",
      label: "People",
      hint: `Who runs ${org.name} and who works on its boards.`,
      count: admins.length + contribIds.length,
    },
    {
      id: "boards",
      label: "Boards",
      hint: "Which boards belong to this organization.",
      count: boardsInOrg.length,
    },
    {
      id: "tags",
      label: "Tags",
      hint: "Tags every board in the organization can use.",
      count: orgTags.length,
    },
    {
      id: "feedback",
      label: "Feedback givers",
      hint: "Who has posted the most across every board here.",
    },
    {
      id: "activity",
      label: "Activity",
      hint: "Who changed what, here and on every board in the organization.",
    },
    {
      id: "advanced",
      label: "Advanced",
      hint: "Permanent actions.",
      apart: true,
    },
  ];
  const tab = pickTab(tabs, asked);

  const orgSettings = (part: "general" | "people" | "boards" | "advanced") => (
    <OrgSettings
      part={part}
      slug={slug}
      name={org.name}
      description={org.description}
      hasPassword={Boolean(org.access_hash)}
      admins={admins}
      currentUserId={me?.id ?? null}
      boardsIn={boardsInOrg}
      boardsAvailable={(mineRows ?? []) as Board[]}
    />
  );

  return (
    <SettingsTabs
      back={{ href: `/o/${slug}`, label: `Back to ${org.name}` }}
      title="Organization settings"
      subtitle={`${org.name} · ${boardsInOrg.length} ${
        boardsInOrg.length === 1 ? "board" : "boards"
      }`}
      baseHref={`/o/${slug}/settings`}
      tabs={tabs}
      current={tab}
    >
      {tab === "general" && (
        <div className="space-y-6">
          {orgSettings("general")}
          <OrgDefaultTemplate
            slug={slug}
            current={org.default_template_id}
            templates={templateChoices}
          />
        </div>
      )}

      {tab === "people" && (
        <div className="space-y-6">
          {orgSettings("people")}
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
      )}

      {tab === "boards" && orgSettings("boards")}

      {tab === "tags" && (
        <TagManager
          idPrefix="pb-org-tags"
          title="Shared tags"
          description={`Available on every board in ${org.name}. A board can add its own on top in its settings.`}
          tags={orgTags}
          add={addTag.bind(null, "org", org.id)}
        />
      )}

      {tab === "feedback" && (
        <section className="panel p-5">
          <h2 className="mb-1 text-lg font-medium">Most feedback</h2>
          <p className="mb-4 text-sm text-muted">
            Feedback added up across all {boardsInOrg.length}{" "}
            {boardsInOrg.length === 1 ? "board" : "boards"} in {org.name},
            counting the cards that exist now. The same name on two boards
            counts as one person.
          </p>
          <ContributorTable
            contributors={contributors}
            showBoards
            idPrefix="pb-org-rank"
          />
        </section>
      )}

      {tab === "activity" && (
        <ActivityList
          entries={await loadActivity({
            orgId: org.id,
            boardIds: boardsInOrg.map((b) => b.id),
          })}
          now={renderedAt()}
          showBoard
        />
      )}

      {tab === "advanced" && orgSettings("advanced")}
    </SettingsTabs>
  );
}
