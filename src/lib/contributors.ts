import { CARD_TYPES, type CardType } from "@/lib/cards";

/**
 * Who posted a piece of feedback, without accounts.
 *
 * A contributor is a name, matched without regard to case or surrounding
 * space, so "Bob" and " bob" are one person. This is deliberately not the
 * browser key cards also carry: real data showed one browser posting under 26
 * different names (someone entering feedback on others' behalf) and several
 * people posting from two devices. Grouping by browser would merge the first
 * and split the second.
 *
 * Names are typed, not verified, so this is a good faith tally rather than
 * proof of who wrote what.
 */
export const ANONYMOUS = "";

export function contributorKey(name: string | null | undefined): string {
  return (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

export type Contributor = {
  /** Normalised name, or ANONYMOUS. Stable across spellings in case only. */
  key: string;
  /** The spelling this person uses most, for display. */
  label: string;
  total: number;
  byType: Partial<Record<CardType, number>>;
  /** Most recent post, ISO timestamp. */
  last: string;
  /** How many distinct boards they posted on. Only meaningful across an org. */
  boards: number;
};

type CardLike = {
  author_name: string | null;
  type: CardType;
  created_at: string;
  board_id?: string;
};

/** Ranked most prolific first. Ties go to whoever posted most recently. */
export function rankContributors(cards: CardLike[]): Contributor[] {
  const people = new Map<
    string,
    {
      spellings: Map<string, number>;
      total: number;
      byType: Partial<Record<CardType, number>>;
      last: string;
      boards: Set<string>;
    }
  >();

  for (const card of cards) {
    const key = contributorKey(card.author_name);
    let person = people.get(key);
    if (!person) {
      person = {
        spellings: new Map(),
        total: 0,
        byType: {},
        last: card.created_at,
        boards: new Set(),
      };
      people.set(key, person);
    }

    const spelling = (card.author_name ?? "").trim();
    if (spelling) {
      person.spellings.set(spelling, (person.spellings.get(spelling) ?? 0) + 1);
    }
    person.total += 1;
    person.byType[card.type] = (person.byType[card.type] ?? 0) + 1;
    if (card.created_at > person.last) person.last = card.created_at;
    if (card.board_id) person.boards.add(card.board_id);
  }

  return [...people.entries()]
    .map(([key, p]) => ({
      key,
      label:
        key === ANONYMOUS
          ? "Anonymous"
          : [...p.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0],
      total: p.total,
      byType: p.byType,
      last: p.last,
      boards: p.boards.size,
    }))
    .sort((a, b) => b.total - a.total || b.last.localeCompare(a.last));
}

/** Types in the canonical order, for rendering a breakdown. */
export function typesIn(byType: Partial<Record<CardType, number>>): CardType[] {
  return CARD_TYPES.filter((t) => (byType[t] ?? 0) > 0);
}

/**
 * Attach a competition rank: equal totals share a rank and the next one skips
 * ahead, so totals of 9, 7, 7, 4 rank 1, 2, 2, 4. Expects ranked input.
 */
export function withRanks<T extends { total: number }>(
  list: T[],
): (T & { rank: number })[] {
  const out: (T & { rank: number })[] = [];
  for (const [i, item] of list.entries()) {
    const before = out[i - 1];
    const rank = before && before.total === item.total ? before.rank : i + 1;
    out.push({ ...item, rank });
  }
  return out;
}
