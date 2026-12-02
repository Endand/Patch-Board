import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { administersOrg, grantFor, isOwner, loadBoard } from "@/lib/access";
import { ContributorManager } from "@/components/ContributorManager";
import { addContributor, removeContributor } from "@/app/contributors/actions";
import { accountsById, currentAccount } from "@/lib/auth";
import type { Card, Section } from "@/lib/cards";
import { BoardSettings } from "./BoardSettings";
import { ModerationQueue } from "./ModerationQueue";
import { SectionManager } from "@/components/SectionManager";
import {
  addSection,
  deleteSection,
  moveSection,
  renameSection,
  setSectionHidden,
} from "./sections";
import { ClearFeedback } from "./ClearFeedback";
import { todoCardIds } from "@/lib/todos";
import { TagManager } from "@/components/TagManager";
import { addTag } from "@/app/tags/actions";
import { tagsForBoard } from "@/lib/tags";
import { ContributorTable } from "@/components/ContributorTable";
import { cardFactsFor } from "@/lib/contributor-data";
import { rankContributors } from "@/lib/contributors";

export const dynamic = "force-dynamic";

const TABS = [
  {
    id: "general",
    label: "General",
    hint: "Name, who can see the board, and what each card asks for.",
  },
  {
    id: "people",
    label: "People",
    hint: "Who runs the board and who works on it.",
  },
  {
    id: "structure",
    label: "Sections & tags",
    hint: "How the board is laid out and how feedback is labeled.",
  },
  {
    id: "feedback",
    label: "Feedback",
    hint: "Every card on the board, and who has posted the most.",
  },
  {
    id: "advanced",
    label: "Advanced",
    hint: "The owner secret, signing out, and permanent actions.",
  },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { slug } = await params;
  const { tab: asked } = await searchParams;
  const tab: TabId = TABS.some((t) => t.id === asked)
    ? (asked as TabId)
    : "general";

  const board = await loadBoard(slug);
  if (!board) notFound();

  // An unclaimed board can still be taken over with its owner secret.
  // Anything else belongs to someone, so there is nothing to offer here.
  if (!isOwner(await grantFor(board))) {
    redirect(board.owner_user_id ? `/b/${slug}` : `/b/${slug}/claim`);
  }

  const [{ data: sectionRows }, { data: cardRows }] = await Promise.all([
    db
      .from("sections")
      .select("id, group_name, name, position, is_hidden")
      .eq("board_id", board.id)
      .order("position"),
    db
      .from("cards")
      .select(
        "id, section_id, type, status, title, body, media_url, author_name, author_key, vote_count, created_at, updated_at, tag_id",
      )
      .eq("board_id", board.id)
      .order("created_at", { ascending: false }),
  ]);

  const sections = (sectionRows ?? []) as Section[];
  const cards = (cardRows ?? []) as Card[];
  const sectionNames = new Map(sections.map((s) => [s.id, s.name]));

  const cardsPerSection = new Map<string, number>();
  for (const card of cards) {
    cardsPerSection.set(
      card.section_id,
      (cardsPerSection.get(card.section_id) ?? 0) + 1,
    );
  }

  const [{ data: adminRows }, me, facts] = await Promise.all([
    db.from("board_admins").select("user_id").eq("board_id", board.id),
    currentAccount(),
    // Paged separately from the queue above, so a board past 1000 cards
    // still ranks everyone rather than whoever fit in the first page.
    cardFactsFor([board.id]),
  ]);
  const contributors = rankContributors(facts);

  // Tags this board can use, with how many of its cards carry each.
  const allTags = await tagsForBoard(board);
  const uses = new Map<string, number>();
  for (const card of cards) {
    if (card.tag_id) uses.set(card.tag_id, (uses.get(card.tag_id) ?? 0) + 1);
  }
  const withUses = (scope: "org" | "board") =>
    allTags
      .filter((t) => t.scope === scope)
      .map((t) => ({
        id: t.id,
        name: t.name,
        color: t.color,
        customColor: t.customColor,
        uses: uses.get(t.id) ?? 0,
      }));
  const boardTags = allTags.map((t) => ({
    id: t.id,
    name: t.name,
    color: t.color,
  }));

  const adminIds = (adminRows ?? []).map((r) => r.user_id as string);
  const people = await accountsById(
    board.owner_user_id ? [board.owner_user_id, ...adminIds] : adminIds,
  );
  const label = (id: string) => people.get(id)?.label ?? "Unknown account";

  // Everyone who runs the organization runs this board too. They are shown
  // here so the list is the truth about who has access, but managed there.
  const { data: org } = board.org_id
    ? await db
        .from("organizations")
        .select("slug, name, owner_user_id")
        .eq("id", board.org_id)
        .maybeSingle<{
          slug: string;
          name: string;
          owner_user_id: string | null;
        }>()
    : { data: null };
  // Contributors: this board's own, and the organization's, which apply here.
  const [{ data: boardContribRows }, { data: orgContribRows }] =
    await Promise.all([
      db.from("board_contributors").select("user_id").eq("board_id", board.id),
      board.org_id
        ? db
            .from("org_contributors")
            .select("user_id")
            .eq("org_id", board.org_id)
        : Promise.resolve({ data: [] }),
    ]);
  const boardContribIds = (boardContribRows ?? []).map(
    (r) => r.user_id as string,
  );
  const orgContribIds = (orgContribRows ?? []).map((r) => r.user_id as string);
  const contribLabels = await accountsById([
    ...boardContribIds,
    ...orgContribIds,
  ]);
  const contribPerson = (id: string) => ({
    id,
    label: contribLabels.get(id)?.label ?? "Unknown account",
  });

  // Org tags are edited where the org is run, but an org admin looking at one
  // of its boards can edit them right here rather than going elsewhere.
  const orgTagsEditable = Boolean(
    me && board.org_id && (await administersOrg(board.org_id, me.id)),
  );

  const { data: orgAdminRows } = board.org_id
    ? await db.from("org_admins").select("user_id").eq("org_id", board.org_id)
    : { data: [] };
  const orgPeople = [
    ...(org?.owner_user_id ? [org.owner_user_id] : []),
    ...(orgAdminRows ?? []).map((r) => r.user_id as string),
  ];
  const orgLabels = await accountsById(orgPeople);
  const inherited = org
    ? orgPeople.map((id) => ({
        id,
        label: orgLabels.get(id)?.label ?? "Unknown account",
        direct: id === board.owner_user_id || adminIds.includes(id),
      }))
    : [];

  const admins = [
    ...(board.owner_user_id
      ? [
          {
            id: board.owner_user_id,
            label: label(board.owner_user_id),
            primary: true,
          },
        ]
      : []),
    ...adminIds.map((id) => ({ id, label: label(id), primary: false })),
  ];

  const counts: Partial<Record<TabId, number>> = {
    people:
      admins.length +
      inherited.filter((a) => !a.direct).length +
      boardContribIds.length +
      orgContribIds.length,
    structure: sections.length,
    feedback: cards.length,
  };
  const current = TABS.find((t) => t.id === tab) ?? TABS[0];

  const boardSettings = (part: "general" | "people" | "advanced") => (
    <BoardSettings
      part={part}
      slug={slug}
      name={board.name}
      subtitle={board.subtitle}
      visibility={board.visibility}
      hasPassword={Boolean(board.access_hash)}
      fields={{
        authorName: board.author_name_mode,
        body: board.body_mode,
        mediaUrl: board.media_url_mode,
      }}
      admins={admins}
      inherited={inherited}
      org={org ? { slug: org.slug, name: org.name } : null}
      currentUserId={me?.id ?? null}
      cardCount={cards.length}
      danger={
        cards.length > 0 ? (
          <ClearFeedback slug={slug} count={cards.length} />
        ) : undefined
      }
    />
  );

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-12">
      <Link
        href={`/b/${slug}`}
        className="text-sm text-muted hover:text-foreground"
      >
        &larr; Back to {board.name}
      </Link>
      <div className="mt-3 mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted">
          {board.name}
          {org && (
            <>
              {" "}
              in{" "}
              <Link
                href={`/o/${org.slug}`}
                className="underline underline-offset-2 hover:text-foreground"
              >
                {org.name}
              </Link>
            </>
          )}
        </p>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="Settings" className="min-w-0 md:sticky md:top-6 md:self-start">
          <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-col md:overflow-visible md:px-0 md:pb-0">
            {TABS.map((t) => {
              const active = t.id === tab;
              return (
                <li
                  key={t.id}
                  className={`shrink-0 ${t.id === "advanced" ? "md:mt-3 md:border-t md:border-edge md:pt-3" : ""}`}
                >
                  <Link
                    href={
                      t.id === "general"
                        ? `/b/${slug}/settings`
                        : `/b/${slug}/settings?tab=${t.id}`
                    }
                    scroll={false}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center justify-between gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition ${
                      active
                        ? "bg-surface font-medium text-foreground ring-1 ring-edge"
                        : "text-muted hover:bg-surface hover:text-foreground"
                    }`}
                  >
                    {t.label}
                    {counts[t.id] !== undefined && (
                      <span className="text-xs tabular-nums text-muted">
                        {counts[t.id]}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0">
          <header className="mb-5">
            <h2 className="text-xl font-semibold tracking-tight">
              {current.label}
            </h2>
            <p className="mt-0.5 text-sm text-muted">{current.hint}</p>
          </header>

          {tab === "general" && boardSettings("general")}

          {tab === "people" && (
            <div className="space-y-6">
              {boardSettings("people")}
              <ContributorManager
                idPrefix="pb-board-contrib"
                description="People who work on this board's feedback without running it. They can see and post on the board even if it is private, and take feedback onto their to-do list. They cannot change settings or moderate. They need an account."
                people={boardContribIds.map(contribPerson)}
                inherited={orgContribIds.map(contribPerson)}
                inheritedFrom={
                  org
                    ? { name: org.name, href: `/o/${org.slug}/settings` }
                    : undefined
                }
                add={addContributor.bind(null, "board", board.id)}
                remove={removeContributor.bind(null, "board", board.id)}
              />
            </div>
          )}

          {tab === "structure" && (
            <div className="space-y-6">
              <SectionManager
                boardSlug={slug}
                description="The board was generated from a template. Add whatever the template does not cover, rename what does not fit, and reorder freely."
                actions={{
                  add: addSection.bind(null, slug),
                  rename: renameSection.bind(null, slug),
                  move: moveSection.bind(null, slug),
                  remove: deleteSection.bind(null, slug),
                  setHidden: setSectionHidden.bind(null, slug),
                }}
                sections={sections.map((section) => ({
                  id: section.id,
                  name: section.name,
                  group_name: section.group_name,
                  is_hidden: section.is_hidden,
                  cardCount: cardsPerSection.get(section.id) ?? 0,
                }))}
              />
              <TagManager
                idPrefix="pb-board-tags"
                description="What a piece of feedback is about, separate from its type. Posters can choose one when they write, and anyone can filter by it."
                tags={withUses("board")}
                inherited={withUses("org")}
                inheritedEditable={orgTagsEditable}
                inheritedFrom={
                  org
                    ? { name: org.name, href: `/o/${org.slug}/settings` }
                    : undefined
                }
                add={addTag.bind(null, "board", board.id)}
              />
            </div>
          )}

          {tab === "feedback" && (
            <div className="space-y-6">
              <section className="panel p-5">
                <h2 className="mb-1 text-lg font-medium">All feedback</h2>
                <p className="mb-4 text-sm text-muted">
                  {cards.length} {cards.length === 1 ? "card" : "cards"}, newest
                  first. Set a status or remove anything that does not belong.
                </p>
                <ModerationQueue
                  slug={slug}
                  cards={cards}
                  sections={sections}
                  sectionNames={Object.fromEntries(sectionNames)}
                  tags={boardTags}
                  todoIds={me ? await todoCardIds(me.id, board.id) : null}
                />
              </section>
              <section className="panel p-5">
                <h2 className="mb-1 text-lg font-medium">Feedback givers</h2>
                <p className="mb-4 text-sm text-muted">
                  Who has given the most feedback, counting the cards that exist
                  now. Names are typed by whoever posts and are not verified.
                  Select a name to see only their feedback.
                </p>
                <ContributorTable
                  contributors={contributors}
                  boardSlug={slug}
                  idPrefix="pb-board-rank"
                />
              </section>
            </div>
          )}

          {tab === "advanced" && boardSettings("advanced")}
        </div>
      </div>
    </main>
  );
}
