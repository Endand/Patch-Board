"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { usePersisted } from "@/lib/persisted";
import {
  CARD_TYPES,
  CARD_TYPE_META,
  byProgress,
  groupSections,
  type BoardTag,
  type Card,
  type CardType,
  type Section,
} from "@/lib/cards";
import { contributorKey, rankContributors } from "@/lib/contributors";
import { DeleteFinished } from "@/components/DeleteFinished";
import { FromFilter } from "@/components/FromFilter";
import { StatusTitle } from "@/components/StatusTitle";
import { TagFilter, filterByTag } from "@/components/TagFilter";

type SetUpdate<T> = Set<T> | ((prev: Set<T>) => Set<T>);
const resolve = <T,>(next: SetUpdate<T>, prev: T[]): T[] => [
  ...(typeof next === "function" ? next(new Set(prev)) : next),
];

/** A board's filter choices. Its sections follow the tags chosen here. */
export type BoardView = {
  types: CardType[];
  tags: string[];
  hideEmpty: boolean;
};
export const BOARD_VIEW: BoardView = { types: [], tags: [], hideEmpty: false };

export function BoardGrid({
  slug,
  sections,
  cards,
  isAdmin = false,
  initialFrom = null,
  tags = [],
}: {
  slug: string;
  sections: Section[];
  cards: Card[];
  /** What feedback can be about, for the tag filter. */
  tags?: BoardTag[];
  /** Admins can narrow the board to one person's feedback. */
  isAdmin?: boolean;
  /** Contributor key to start filtered to, from a ranking link. */
  initialFrom?: string | null;
}) {
  // Empty means no filter rather than "hide everything", so a board opens
  // showing all of its feedback.
  // Filter choices are remembered per board in this browser, so coming back
  // to a board shows it the way it was left. The person filter is not kept:
  // it is a moderation lookup, usually reached from a ranking link.
  const [view, setView] = usePersisted<BoardView>(
    `pb-view:${slug}`,
    BOARD_VIEW,
  );
  const active = useMemo(() => new Set(view.types), [view.types]);
  // A tag deleted since it was chosen would otherwise hide everything.
  const chosenTags = useMemo(
    () =>
      new Set(
        view.tags.filter((id) => id === "" || tags.some((t) => t.id === id)),
      ),
    [view.tags, tags],
  );
  const hideEmpty = view.hideEmpty;
  const setActive = (next: SetUpdate<CardType>) =>
    setView((v) => ({ ...v, types: resolve(next, v.types) }));
  const setChosenTags = (next: SetUpdate<string>) =>
    setView((v) => ({ ...v, tags: resolve(next, [...chosenTags]) }));
  const setHideEmpty = (hide: boolean) =>
    setView((v) => ({ ...v, hideEmpty: hide }));
  const [from, setFrom] = useState<string | null>(isAdmin ? initialFrom : null);

  const contributors = useMemo(
    () => (isAdmin ? rankContributors(cards) : []),
    [cards, isAdmin],
  );

  // The person filter applies first, so the type chips count what that
  // person said rather than the whole board.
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

  const visible = useMemo(
    () => (active.size === 0 ? byTag : byTag.filter((c) => active.has(c.type))),
    [byTag, active],
  );

  const bySection = useMemo(() => {
    const map = new Map<string, Card[]>();
    for (const card of visible) {
      const list = map.get(card.section_id);
      if (list) list.push(card);
      else map.set(card.section_id, [card]);
    }
    // Each section's preview leads with what still needs doing.
    for (const list of map.values()) list.sort(byProgress);
    return map;
  }, [visible]);

  function toggle(type: CardType) {
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  }

  const filtering = active.size > 0 || from !== null || chosenTags.size > 0;

  function toggleTag(id: string) {
    setChosenTags((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const groups = groupSections(sections);

  return (
    <>
      {isAdmin && (
        <DeleteFinished slug={slug} cards={visible} filtering={filtering} />
      )}

      <div className="sticky top-[57px] z-20 mb-6 -mx-2 flex flex-wrap items-center gap-2 rounded-lg bg-background/85 px-2 py-2.5 backdrop-blur-md">
        {CARD_TYPES.filter((type) => totals.has(type)).map((type) => {
          const meta = CARD_TYPE_META[type];
          const on = active.has(type);
          return (
            <button
              key={type}
              type="button"
              onClick={() => toggle(type)}
              aria-pressed={on}
              title={`${on ? "Stop showing only" : "Show only"} ${meta.label}`}
              className={`chip ${meta.tone} inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                active.size > 0 && !on ? "opacity-40 hover:opacity-70" : ""
              }`}
            >
              <span aria-hidden>{meta.glyph}</span>
              {meta.label}
              <span className="opacity-70">{totals.get(type)}</span>
            </button>
          );
        })}

        {isAdmin && (
          <FromFilter
            id="pb-board-from"
            contributors={contributors}
            value={from}
            onChange={setFrom}
          />
        )}

        {filtering && (
          <button
            type="button"
            onClick={() => {
              setActive(new Set());
              setFrom(null);
              setChosenTags(new Set());
            }}
            className="rounded-full border border-edge px-2.5 py-1 text-xs text-muted transition hover:text-foreground"
          >
            Clear filter
          </button>
        )}

        {/* A filter already leaves out sections with nothing in it. */}
        {!filtering && (
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={hideEmpty}
              onChange={(e) => setHideEmpty(e.target.checked)}
              className="accent-current"
            />
            Hide empty sections
          </label>
        )}

        {tags.length > 0 && (
          <div className="basis-full">
            <TagFilter
              tags={tags}
              cards={byPerson}
              chosen={chosenTags}
              onToggle={toggleTag}
            />
          </div>
        )}
      </div>

      {filtering && visible.length === 0 && (
        <p className="mb-6 text-sm text-muted">
          Nothing on this board matches that filter.
        </p>
      )}

      <div className="space-y-10">
        {groups.map((group, i) => {
          const shown = group.sections.filter(
            (s) =>
              (!hideEmpty && !filtering) ||
              (bySection.get(s.id)?.length ?? 0) > 0,
          );
          if (shown.length === 0) return null;

          return (
            <section key={group.name ?? `ungrouped-${i}`}>
              {group.name && (
                <h2 className="mb-3 text-xs font-medium uppercase tracking-widest text-muted">
                  {group.name}
                </h2>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {shown.map((section) => (
                  <SectionCard
                    key={section.id}
                    slug={slug}
                    section={section}
                    cards={bySection.get(section.id) ?? []}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function SectionCard({
  slug,
  section,
  cards,
}: {
  slug: string;
  section: Section;
  cards: Card[];
}) {
  const counts = new Map<CardType, number>();
  for (const card of cards) {
    counts.set(card.type, (counts.get(card.type) ?? 0) + 1);
  }
  const empty = cards.length === 0;

  return (
    <Link
      href={`/b/${slug}/s/${section.id}`}
      className={`panel lift block p-4 ${
        empty ? "opacity-60 hover:opacity-100" : ""
      }`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-medium">{section.name}</h3>
        <span className="text-xs text-muted">{cards.length || ""}</span>
      </div>

      {empty ? (
        <p className="mt-3 text-sm text-muted">No feedback yet.</p>
      ) : (
        <>
          <ul className="mt-2 flex flex-wrap gap-1">
            {CARD_TYPES.filter((t) => counts.has(t)).map((type) => (
              <li
                key={type}
                title={`${counts.get(type)} ${CARD_TYPE_META[type].label}`}
                className={`chip ${CARD_TYPE_META[type].tone} inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium`}
              >
                <span aria-hidden>{CARD_TYPE_META[type].glyph}</span>
                {counts.get(type)}
              </li>
            ))}
          </ul>
          <ul className="mt-3 space-y-2">
            {cards.slice(0, 4).map((card) => (
              <li
                key={card.id}
                className="relative overflow-hidden rounded border border-edge bg-surface-2 py-1.5 pl-3 pr-2 text-sm"
              >
                <span
                  aria-hidden
                  className={`edge ${CARD_TYPE_META[card.type].tone} absolute inset-y-0 left-0 w-0.5`}
                />
                <StatusTitle title={card.title} status={card.status} />
              </li>
            ))}
          </ul>
          {cards.length > 4 && (
            <p className="mt-2 text-xs text-muted">+{cards.length - 4} more</p>
          )}
        </>
      )}
    </Link>
  );
}
