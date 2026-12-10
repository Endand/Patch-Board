import "server-only";
import { db } from "@/lib/supabase";
import { accountsById } from "@/lib/auth";
import type { BoardRow } from "@/lib/access";
import type { CardStatus, CardType } from "@/lib/cards";

type Row = {
  id: string;
  kind: "card" | "custom";
  card_id: string | null;
  board_id: string | null;
  title: string;
  done: boolean;
  created_at: string;
  assigned_by: string | null;
  position: number | null;
};

export type TodoEntry = {
  id: string;
  kind: "card" | "custom";
  title: string;
  createdAt: string;
  /**
   * Personal entries use their own flag. Feedback entries are done when the
   * card is fixed, so changing its status anywhere moves the entry too.
   */
  done: boolean;
  /** The card's status, for feedback entries whose card still exists. */
  status: CardStatus | null;
  card: { id: string; type: CardType } | null;
  board: {
    slug: string;
    name: string;
    org: { slug: string; name: string } | null;
  } | null;
  section: { id: string; name: string } | null;
  /** Feedback that was deleted after it was added. */
  cardGone: boolean;
  /** The board it is filed under, for personal entries too. */
  boardId: string | null;
  /** Its place in the owner's queue; null until they first move things. */
  position: number | null;
  /** The admin who put it on this list, when it was not taken on by choice. */
  assignedBy: string | null;
};

export async function loadTodos(userId: string): Promise<TodoEntry[]> {
  const { data } = await db
    .from("todos")
    .select(
      "id, kind, card_id, board_id, title, done, created_at, assigned_by, position",
    )
    .eq("user_id", userId)
    // The owner's own order first; anything never moved after it, oldest first.
    .order("position", { ascending: true, nullsFirst: false })
    .order("created_at");
  const rows = (data ?? []) as Row[];
  const assigners = await accountsById([
    ...new Set(
      rows
        .map((r) => r.assigned_by)
        .filter((x): x is string => !!x && x !== userId),
    ),
  ]);

  const cardIds = rows.map((r) => r.card_id).filter((x): x is string => !!x);
  const { data: cardRows } = cardIds.length
    ? await db
        .from("cards")
        .select("id, title, type, status, section_id, board_id")
        .in("id", cardIds)
    : { data: [] };
  const cards = new Map(
    (cardRows ?? []).map((c) => [
      c.id as string,
      c as {
        id: string;
        title: string;
        type: CardType;
        status: CardStatus;
        section_id: string;
        board_id: string;
      },
    ]),
  );

  const boardIds = [
    ...new Set(rows.map((r) => r.board_id).filter((x): x is string => !!x)),
  ];
  const sectionIds = [...new Set([...cards.values()].map((c) => c.section_id))];
  const [{ data: boardRows }, { data: sectionRows }] = await Promise.all([
    boardIds.length
      ? db.from("boards").select("id, slug, name, org_id").in("id", boardIds)
      : Promise.resolve({ data: [] }),
    sectionIds.length
      ? db.from("sections").select("id, name").in("id", sectionIds)
      : Promise.resolve({ data: [] }),
  ]);
  const boards = new Map((boardRows ?? []).map((b) => [b.id as string, b]));
  const orgIds = [
    ...new Set(
      (boardRows ?? [])
        .map((b) => b.org_id as string | null)
        .filter((x): x is string => !!x),
    ),
  ];
  const { data: orgRows } = orgIds.length
    ? await db.from("organizations").select("id, slug, name").in("id", orgIds)
    : { data: [] };
  const orgs = new Map(
    (orgRows ?? []).map((o) => [
      o.id as string,
      { slug: o.slug as string, name: o.name as string },
    ]),
  );
  const sections = new Map((sectionRows ?? []).map((s) => [s.id as string, s]));

  return rows.map((r) => {
    const card = r.card_id ? cards.get(r.card_id) : undefined;
    const board = r.board_id ? boards.get(r.board_id) : undefined;
    const section = card ? sections.get(card.section_id) : undefined;
    return {
      id: r.id,
      kind: r.kind,
      // The live title when the card still exists, so admin edits show up.
      title: card?.title ?? r.title,
      createdAt: r.created_at,
      done: card
        ? card.status === "fixed" || card.status === "wontfix"
        : r.done,
      status: card?.status ?? null,
      card: card ? { id: card.id, type: card.type } : null,
      board: board
        ? {
            slug: board.slug as string,
            name: board.name as string,
            org: orgs.get(board.org_id as string) ?? null,
          }
        : null,
      section: section
        ? { id: section.id as string, name: section.name as string }
        : null,
      cardGone: r.kind === "card" && !card,
      boardId: board ? (board.id as string) : null,
      position: r.position,
      assignedBy:
        r.assigned_by && r.assigned_by !== userId
          ? (assigners.get(r.assigned_by)?.label ?? "an admin")
          : null,
    };
  });
}

/** Which of a board's cards are on this person's list, to label them. */
export async function todoCardIds(
  userId: string,
  boardId: string,
): Promise<string[]> {
  const { data } = await db
    .from("todos")
    .select("card_id")
    .eq("user_id", userId)
    .eq("board_id", boardId)
    .not("card_id", "is", null);
  return (data ?? []).map((r) => r.card_id as string);
}

/** Entries still to do, for the count in the header. */
export async function openTodoCount(userId: string): Promise<number> {
  const entries = await loadTodos(userId);
  return entries.filter((e) => !e.done).length;
}

/**
 * Whether the To-do list is any use to this account: they run or contribute
 * to at least one board or organization, or already have something on it.
 */
export async function todoEligible(userId: string): Promise<boolean> {
  const any = async (table: string, column: string) => {
    const { count } = await db
      .from(table)
      .select(column, { count: "exact", head: true })
      .eq(column, userId);
    return Boolean(count);
  };
  const checks = await Promise.all([
    any("boards", "owner_user_id"),
    any("organizations", "owner_user_id"),
    any("board_admins", "user_id"),
    any("org_admins", "user_id"),
    any("board_contributors", "user_id"),
    any("org_contributors", "user_id"),
    any("todos", "user_id"),
  ]);
  return checks.some(Boolean);
}

/** Someone who has a card on their to-do list, and for how long. */
export type Taker = { id: string; label: string; days: number; you: boolean };

/**
 * Who has taken each card on a board, so admins and contributors can see who
 * is on what and spot work that has gone quiet.
 */
export async function takersFor(
  boardId: string,
  viewerId: string | null,
): Promise<Record<string, Taker[]>> {
  const { data } = await db
    .from("todos")
    .select("card_id, user_id, created_at")
    .eq("board_id", boardId)
    .eq("kind", "card")
    .not("card_id", "is", null)
    .order("created_at");
  const rows = (data ?? []) as {
    card_id: string;
    user_id: string;
    created_at: string;
  }[];
  if (rows.length === 0) return {};

  const people = await accountsById([...new Set(rows.map((r) => r.user_id))]);
  const now = Date.now();
  const out: Record<string, Taker[]> = {};
  for (const r of rows) {
    (out[r.card_id] ??= []).push({
      id: r.user_id,
      label: people.get(r.user_id)?.label ?? "an account",
      days: Math.floor((now - new Date(r.created_at).getTime()) / 86_400_000),
      you: r.user_id === viewerId,
    });
  }
  return out;
}

/** Someone a card can be assigned to. */
export type TeamMember = { id: string; label: string };

/**
 * Everyone who can work on a board's feedback, so an admin can hand a card to
 * one of them: its owner and admins, its contributors, and the same people
 * from its organization.
 */
export async function boardTeam(board: BoardRow): Promise<TeamMember[]> {
  const ids = async (table: string, column: string, value: string) => {
    const { data } = await db.from(table).select("user_id").eq(column, value);
    return (data ?? []).map((r) => r.user_id as string);
  };
  const orgId = board.org_id;
  const [boardAdmins, boardContributors, orgAdmins, orgContributors, org] =
    await Promise.all([
      ids("board_admins", "board_id", board.id),
      ids("board_contributors", "board_id", board.id),
      orgId ? ids("org_admins", "org_id", orgId) : Promise.resolve([]),
      orgId ? ids("org_contributors", "org_id", orgId) : Promise.resolve([]),
      orgId
        ? db
            .from("organizations")
            .select("owner_user_id")
            .eq("id", orgId)
            .maybeSingle<{ owner_user_id: string | null }>()
        : Promise.resolve({ data: null }),
    ]);
  const everyone = new Set(
    [
      board.owner_user_id,
      org.data?.owner_user_id ?? null,
      ...boardAdmins,
      ...boardContributors,
      ...orgAdmins,
      ...orgContributors,
    ].filter((x): x is string => !!x),
  );
  const people = await accountsById([...everyone]);
  return [...people.values()]
    .map((a) => ({ id: a.id, label: a.label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Everyone this account can hand work to: the admins and contributors of
 * every board and organization it runs, itself left out. Assigning stays
 * inside the teams someone already leads.
 */
export async function assignablePeople(userId: string): Promise<TeamMember[]> {
  const col = async (table: string, select: string, column: string, value: string) =>
    ((await db.from(table).select(select).eq(column, value)).data ?? []) as unknown as Record<string, string>[];
  const inList = async (table: string, select: string, column: string, values: string[]) =>
    values.length
      ? (((await db.from(table).select(select).in(column, values)).data ?? []) as unknown as Record<string, string | null>[])
      : [];

  // What this account runs: organizations, then boards directly or through them.
  const [ownedOrgs, adminOrgs, ownedBoards, adminBoards] = await Promise.all([
    col("organizations", "id", "owner_user_id", userId),
    col("org_admins", "org_id", "user_id", userId),
    col("boards", "id", "owner_user_id", userId),
    col("board_admins", "board_id", "user_id", userId),
  ]);
  const runOrgs = [...new Set([...ownedOrgs.map((o) => o.id), ...adminOrgs.map((o) => o.org_id)])];
  const orgBoards = await inList("boards", "id", "org_id", runOrgs);
  const boardIds = [
    ...new Set([
      ...ownedBoards.map((b) => b.id),
      ...adminBoards.map((b) => b.board_id),
      ...orgBoards.map((b) => b.id as string),
    ]),
  ];
  if (boardIds.length === 0 && runOrgs.length === 0) return [];

  // Everyone who works on those boards, including through their organizations.
  const boards = await inList("boards", "owner_user_id, org_id", "id", boardIds);
  const orgIds = [
    ...new Set([...runOrgs, ...boards.map((b) => b.org_id).filter((x): x is string => !!x)]),
  ];
  const groups = await Promise.all([
    inList("board_admins", "user_id", "board_id", boardIds),
    inList("board_contributors", "user_id", "board_id", boardIds),
    inList("org_admins", "user_id", "org_id", orgIds),
    inList("org_contributors", "user_id", "org_id", orgIds),
    inList("organizations", "owner_user_id", "id", orgIds),
  ]);
  const ids = new Set<string>();
  for (const b of boards) if (b.owner_user_id) ids.add(b.owner_user_id);
  for (const rows of groups) {
    for (const r of rows) {
      const id = r.user_id ?? r.owner_user_id;
      if (id) ids.add(id);
    }
  }
  ids.delete(userId);

  const people = await accountsById([...ids]);
  return [...people.values()]
    .map((a) => ({ id: a.id, label: a.label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Work this account has handed to someone else, to keep track of it. */
export type HandedOut = {
  id: string;
  kind: "card" | "custom";
  title: string;
  to: string;
  done: boolean;
  createdAt: string;
};

export async function handedOutBy(userId: string): Promise<HandedOut[]> {
  const { data } = await db
    .from("todos")
    .select("id, kind, user_id, card_id, title, done, created_at")
    .eq("assigned_by", userId)
    .neq("user_id", userId)
    .order("created_at");
  const rows = (data ?? []) as {
    id: string;
    kind: "card" | "custom";
    user_id: string;
    card_id: string | null;
    title: string;
    done: boolean;
    created_at: string;
  }[];
  if (rows.length === 0) return [];

  const cardIds = rows.map((r) => r.card_id).filter((x): x is string => !!x);
  const [people, { data: cards }] = await Promise.all([
    accountsById([...new Set(rows.map((r) => r.user_id))]),
    cardIds.length
      ? db.from("cards").select("id, title, status").in("id", cardIds)
      : Promise.resolve({ data: [] as { id: string; title: string; status: string }[] }),
  ]);
  const byId = new Map((cards ?? []).map((c) => [c.id as string, c]));
  return rows.map((r) => {
    const card = r.card_id ? byId.get(r.card_id) : undefined;
    return {
      id: r.id,
      kind: r.kind,
      title: (card?.title as string | undefined) ?? r.title,
      to: people.get(r.user_id)?.label ?? "an account",
      // Feedback is done when its card is; a personal entry by its own tick.
      done: card ? card.status === "fixed" || card.status === "wontfix" : r.done,
      createdAt: r.created_at,
    };
  });
}

/** A board someone can file their own to-do entries under. */
export type FilingBoard = {
  id: string;
  slug: string;
  name: string;
  org: { slug: string; name: string } | null;
};

/**
 * The boards this account works on, as admin or contributor, directly or
 * through an organization: the places a personal entry can be filed under.
 */
export async function workableBoards(userId: string): Promise<FilingBoard[]> {
  const col = async (table: string, select: string, column: string) =>
    ((await db.from(table).select(select).eq(column, userId)).data ??
      []) as unknown as Record<string, string>[];

  const [ownedOrgs, adminOrgs, contribOrgs, ownedBoards, adminBoards, contribBoards] =
    await Promise.all([
      col("organizations", "id", "owner_user_id"),
      col("org_admins", "org_id", "user_id"),
      col("org_contributors", "org_id", "user_id"),
      col("boards", "id", "owner_user_id"),
      col("board_admins", "board_id", "user_id"),
      col("board_contributors", "board_id", "user_id"),
    ]);
  const orgIds = [
    ...new Set([
      ...ownedOrgs.map((o) => o.id),
      ...adminOrgs.map((o) => o.org_id),
      ...contribOrgs.map((o) => o.org_id),
    ]),
  ];
  const boardIds = [
    ...new Set([
      ...ownedBoards.map((b) => b.id),
      ...adminBoards.map((b) => b.board_id),
      ...contribBoards.map((b) => b.board_id),
    ]),
  ];

  const select = "id, slug, name, org_id";
  const [{ data: direct }, { data: viaOrg }] = await Promise.all([
    boardIds.length
      ? db.from("boards").select(select).in("id", boardIds)
      : Promise.resolve({ data: [] }),
    orgIds.length
      ? db.from("boards").select(select).in("org_id", orgIds)
      : Promise.resolve({ data: [] }),
  ]);
  const boards = new Map(
    [...(direct ?? []), ...(viaOrg ?? [])].map((b) => [b.id as string, b]),
  );
  const allOrgIds = [
    ...new Set(
      [...boards.values()]
        .map((b) => b.org_id as string | null)
        .filter((x): x is string => !!x),
    ),
  ];
  const { data: orgRows } = allOrgIds.length
    ? await db.from("organizations").select("id, slug, name").in("id", allOrgIds)
    : { data: [] };
  const orgs = new Map(
    (orgRows ?? []).map((o) => [
      o.id as string,
      { slug: o.slug as string, name: o.name as string },
    ]),
  );

  return [...boards.values()]
    .map((b) => ({
      id: b.id as string,
      slug: b.slug as string,
      name: b.name as string,
      org: orgs.get(b.org_id as string) ?? null,
    }))
    .sort(
      (a, b) =>
        (a.org?.name ?? "￿").localeCompare(b.org?.name ?? "￿") ||
        a.name.localeCompare(b.name),
    );
}
