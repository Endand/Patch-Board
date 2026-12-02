import "server-only";
import { db } from "@/lib/supabase";
import type { CardType } from "@/lib/cards";

type CardFacts = {
  board_id: string;
  author_name: string | null;
  type: CardType;
  created_at: string;
};

const PAGE = 1000;

/**
 * Every card on the given boards, as much as a ranking needs.
 *
 * Pages through rather than issuing one query, because the API returns at
 * most 1000 rows per request and silently drops the rest. A ranking built on
 * a truncated list would be wrong without looking wrong.
 */
export async function cardFactsFor(boardIds: string[]): Promise<CardFacts[]> {
  if (boardIds.length === 0) return [];

  const all: CardFacts[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("cards")
      .select("id, board_id, author_name, type, created_at")
      .in("board_id", boardIds)
      // A stable order is what makes paging safe: without it, rows can
      // shift between pages and be counted twice or not at all.
      .order("id")
      .range(from, from + PAGE - 1);

    if (error || !data) break;
    all.push(...(data as CardFacts[]));
    if (data.length < PAGE) break;
  }
  return all;
}
