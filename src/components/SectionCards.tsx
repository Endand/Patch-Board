"use client";

import { useMemo, useState } from "react";
import { BOARD_VIEW, type BoardView } from "@/components/BoardGrid";
import { usePersisted } from "@/lib/persisted";
import {
  CARD_TYPES,
  CARD_TYPE_META,
  STATUS_LABEL,
  byProgress,
  type Card,
  type CardStatus,
  type BoardTag,
  type CardType,
  type Section,
} from "@/lib/cards";
import { CardItem } from "@/components/CardItem";
import { FromFilter } from "@/components/FromFilter";
import { TagFilter, filterByTag } from "@/components/TagFilter";
import { contributorKey, rankContributors } from "@/lib/contributors";

/** Statuses that mean "already dealt with", offered as quick hide toggles. */
const RESOLVED: CardStatus[] = ["acknowledged", "fixed", "wontfix"];

type SetUpdate<T> = Set<T> | ((prev: Set<T>) => Set<T>);
const resolve = <T,>(next: SetUpdate<T>, prev: T[]): T[] => [
  ...(typeof next === "function" ? next(new Set(prev)) : next),
];

export function SectionCards({
  slug,
  cards,
  sections,
  canVote,
  isOwner,
  canTag = false,
  takers = {},
  team = [],
  tags = [],
  todoIds = null,
  viewKey,
}: {
  slug: string;
  cards: Card[];
  sections: Section[];
  canVote: boolean;
  isOwner: boolean;
  canTag?: boolean;
  /** Who has each card on their to-do list, by card id. */
  takers?: Record<string, { id: string; label: string; days: number; you: boolean }[]>;
  /** Who admins can assign cards to; empty for everyone else. */
  team?: { id: string; label: string }[];
  tags?: BoardTag[];
  /** Cards on the viewer's to-do list; null when they cannot keep one here. */
  todoIds?: string[] | null;
  /** Where this page's filter choices are remembered. */
  viewKey: string;
}) {
  // Remembered per move page in this browser; the person filter is not.
  const [view, setView] = usePersisted<{
    types: CardType[];
    hidden: CardStatus[];
  }>(`pb-view:${viewKey}`, { types: [], hidden: [] });
  // Tags are shared with the board and its other sections, so opening a
  // section from a filtered board keeps showing only those tags.
  const [boardView, setBoardView] = usePersisted<BoardView>(
    `pb-view:${slug}`,
    BOARD_VIEW,
  );
  const activeTypes = useMemo(() => new Set(view.types), [view.types]);
  const hidden = useMemo(() => new Set(view.hidden), [view.hidden]);
  const chosenTags = useMemo(
    () =>
      new Set(
        boardView.tags.filter((id) => id === "" || tags.some((t) => t.id === id)),
      ),
    [boardView.tags, tags],
  );
  const setActiveTypes = (next: SetUpdate<CardType>) =>
    setView((v) => ({ ...v, types: resolve(next, v.types) }));
  const setHidden = (next: SetUpdate<CardStatus>) =>
    setView((v) => ({ ...v, hidden: resolve(next, v.hidden) }));
  const setChosenTags = (next: SetUpdate<string>) =>
    setBoardView((v) => ({ ...v, tags: resolve(next, [...chosenTags]) }));
  const [from, setFrom] = useState<string | null>(null);

  const contributors = useMemo(
    () => (isOwner ? rankContributors(cards) : []),
    [cards, isOwner],
  );

  // One person first, so the chips below count only what they said.
  const byPerson = useMemo(
    () =>
      from === null
        ? cards
        : cards.filter((c) => contributorKey(c.author_name) === from),
    [cards, from],
  );

  const byTag = useMemo(
    () => filterByTag(byPerson, chosenTags),
    [byPerson, chosenTags],
  );

  const totals = useMemo(() => {
    const counts = new Map<CardType, number>();
    for (const card of byTag) {
      counts.set(card.type, (counts.get(card.type) ?? 0) + 1);
    }
    return counts;
  }, [byTag]);

  const statusTotals = useMemo(() => {
    const counts = new Map<CardStatus, number>();
    for (const card of byTag) {
      counts.set(card.status, (counts.get(card.status) ?? 0) + 1);
    }
    return counts;
  }, [byTag]);

  const visible = useMemo(
    () =>
      byTag
        .filter(
          (card) =>
            (activeTypes.size === 0 || activeTypes.has(card.type)) &&
            !hidden.has(card.status),
        )
        // Open at the top, fixed and won't fix at the bottom.
        .sort(byProgress),
    [byTag, activeTypes, hidden],
  );

  function toggleType(type: CardType) {
    setActiveTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  }

  function toggleStatus(status: CardStatus) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  }

  const filteringTypes = activeTypes.size > 0;
  const filtering =
    filteringTypes || hidden.size > 0 || from !== null || chosenTags.size > 0;

  function toggleTag(id: string) {
    setChosenTags((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const offered = RESOLVED.filter(
    (s) => (statusTotals.get(s) ?? 0) > 0 || hidden.has(s),
  );

  if (cards.length === 0) return null;

  return (
    <>
      <div className="mb-4 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {CARD_TYPES.filter((type) => totals.has(type)).map((type) => {
            const meta = CARD_TYPE_META[type];
            const on = activeTypes.has(type);
            return (
              <button
                key={type}
                type="button"
                onClick={() => toggleType(type)}
                aria-pressed={on}
                title={`${on ? "Stop showing only" : "Show only"} ${meta.label}`}
                className={`chip ${meta.tone} inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  filteringTypes && !on ? "opacity-40 hover:opacity-70" : ""
                }`}
              >
                <span aria-hidden>{meta.glyph}</span>
                {meta.label}
                <span className="opacity-70">{totals.get(type)}</span>
              </button>
            );
          })}

          {isOwner && (
            <FromFilter
              id="pb-section-from"
              contributors={contributors}
              value={from}
              onChange={setFrom}
            />
          )}

          {filtering && (
            <button
              type="button"
              onClick={() => {
                setActiveTypes(new Set());
                setHidden(new Set());
                setFrom(null);
                setChosenTags(new Set());
              }}
              className="rounded-full border border-edge px-2.5 py-1 text-xs text-muted transition hover:text-foreground"
            >
              Clear filters
            </button>
          )}
        </div>

        <TagFilter
          tags={tags}
          cards={byPerson}
          chosen={chosenTags}
          onToggle={toggleTag}
        />

        {offered.length > 0 && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
            <span>Hide</span>
            {offered.map((status) => (
              <label
                key={status}
                className="flex cursor-pointer items-center gap-1.5"
              >
                <input
                  type="checkbox"
                  checked={hidden.has(status)}
                  onChange={() => toggleStatus(status)}
                  className="accent-current"
                />
                {STATUS_LABEL[status]}
                <span className="opacity-70">{statusTotals.get(status) ?? 0}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-muted">
          Everything here is filtered out. Clear the filters to see all{" "}
          {cards.length}.
        </p>
      ) : (
        <div className="space-y-3">
          {visible.map((card) => (
            <CardItem
              key={card.id}
              card={card}
              slug={slug}
              sections={sections}
              tags={tags}
              todo={todoIds ? { inList: todoIds.includes(card.id) } : null}
              canVote={canVote}
              isOwner={isOwner}
              canTag={canTag}
              takers={takers[card.id]}
              team={team}
            />
          ))}
        </div>
      )}
    </>
  );
}
