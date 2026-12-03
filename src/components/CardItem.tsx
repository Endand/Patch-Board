"use client";

import { useState, useTransition } from "react";
import {
  deleteCard,
  setCardStatus,
  setCardTag,
  toggleVote,
} from "@/app/actions";
import {
  CARD_STATUSES,
  CARD_TYPE_META,
  STATUS_LABEL,
  formatDate,
  type Card,
  type CardStatus,
  type BoardTag,
  type Section,
} from "@/lib/cards";
import { setVoted, useClientKey, useHasVoted } from "@/lib/identity";
import { CardEditForm } from "@/components/CardEditForm";
import { MediaEmbed } from "@/components/MediaEmbed";
import { StatusTitle } from "@/components/StatusTitle";
import { TodoButton, useCardView } from "@/components/TodoButton";
import { TakenBy } from "@/components/TakenBy";
import { TagChip, tagStyle } from "@/components/TagChip";

export function CardItem({
  card,
  slug,
  sections,
  tags = [],
  todo = null,
  canVote,
  isOwner,
  canTag = false,
  takers = [],
}: {
  card: Card;
  slug: string;
  sections: Section[];
  tags?: BoardTag[];
  /** Set for signed in admins: whether this card is on their list. */
  todo?: { inList: boolean } | null;
  canVote: boolean;
  isOwner: boolean;
  /** Admins and contributors can change which tag the card carries. */
  canTag?: boolean;
  /** Who has it on their to-do list, shown to admins and contributors. */
  takers?: { label: string; days: number; you: boolean }[];
}) {
  const meta = CARD_TYPE_META[card.type];
  const tag = card.tag_id ? tags.find((t) => t.id === card.tag_id) : undefined;
  const key = useClientKey();
  const voted = useHasVoted(card.id);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [view, change] = useCardView(card.status, todo?.inList ?? false, takers);

  const mine = Boolean(key) && card.author_key === key;
  const edited = card.updated_at && card.updated_at !== card.created_at;

  function vote() {
    start(async () => {
      const result = await toggleVote(slug, card.id, key);
      if (!result.ok) return setError(result.error);
      setVoted(card.id, !voted);
    });
  }

  return (
    <article className="relative overflow-hidden rounded-lg border border-edge bg-surface">
      <span
        aria-hidden
        className={`edge ${meta.tone} absolute inset-y-0 left-0 w-1`}
      />
      <div className="py-3 pl-5 pr-3">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`chip ${meta.tone} inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium`}
          >
            <span aria-hidden>{meta.glyph}</span>
            {meta.label}
          </span>
          {canTag && tags.length > 0 && !editing ? (
            <label
              style={tag ? tagStyle(tag.color) : undefined}
              className={`relative inline-flex items-center rounded-md text-[11px] ${
                tag
                  ? "tag-pill"
                  : "border border-dashed border-edge text-muted hover:text-foreground"
              }`}
              title="Change the tag"
            >
              <span className="sr-only">Tag</span>
              {/* Keyed on the tag, so a change made anywhere else shows here. */}
              <select
                key={card.tag_id ?? ""}
                defaultValue={card.tag_id ?? ""}
                disabled={pending}
                onChange={(e) =>
                  start(async () => {
                    const r = await setCardTag(slug, card.id, e.target.value);
                    if (!r.ok) setError(r.error);
                  })
                }
                className="cursor-pointer appearance-none bg-transparent py-0.5 pr-4 pl-1.5 outline-none"
              >
                <option value="">+ Tag</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.id}>
                    #{t.name}
                  </option>
                ))}
              </select>
              <span
                aria-hidden
                className="pointer-events-none absolute right-1 text-[9px] opacity-60"
              >
                ▾
              </span>
            </label>
          ) : (
            tag && <TagChip name={tag.name} color={tag.color} size="xs" />
          )}
          {view.status !== "open" && (
            <span className="rounded-full border border-edge px-2 py-0.5 text-[11px] text-muted">
              {STATUS_LABEL[view.status]}
            </span>
          )}
          <span className="ml-auto flex items-center gap-2">
            {canVote && (
              <button
                type="button"
                onClick={vote}
                disabled={pending || !key}
                aria-pressed={voted}
                className={`rounded border px-2 py-0.5 text-xs transition ${
                  voted
                    ? "border-edge bg-background font-medium"
                    : "border-transparent text-muted hover:text-foreground"
                }`}
              >
                ▲ {card.vote_count}
              </button>
            )}
            {!canVote && card.vote_count > 0 && (
              <span className="text-xs text-muted">▲ {card.vote_count}</span>
            )}
          </span>
        </div>

        {editing ? (
          <div className="mt-3">
            <CardEditForm
              slug={slug}
              card={card}
              sections={sections}
              tags={tags}
              onDone={() => setEditing(false)}
            />
          </div>
        ) : (
          <>
            <h3 className="mt-2 font-medium">
              <StatusTitle title={card.title} status={view.status} />
            </h3>
            {card.body && (
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted">
                {card.body}
              </p>
            )}
            {card.media_url && <MediaEmbed url={card.media_url} />}
          </>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
          <span>{card.author_name || "Anonymous"}</span>
          <time dateTime={card.created_at}>{formatDate(card.created_at)}</time>
          {edited && (
            <span
              title={`Edited by an admin on ${formatDate(card.updated_at)}`}
            >
              edited
            </span>
          )}

          {view.takers.length > 0 && !editing && (
            <TakenBy
              slug={slug}
              cardId={card.id}
              status={view.status}
              takers={view.takers}
              canRelease={isOwner}
            />
          )}

          {todo && !editing && (
            <span className="ml-auto">
              <TodoButton
                slug={slug}
                cardId={card.id}
                inTodo={view.inTodo}
                onTake={() => change({ take: true })}
              />
            </span>
          )}

          {isOwner && !editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className={`${todo ? "" : "ml-auto "}hover:text-foreground`}
            >
              Edit
            </button>
          )}

          {isOwner && (
            <label className="flex items-center gap-1">
              <span className="sr-only">Status</span>
              {/* Keyed on the status: the to-do list changes it too, and an
                  uncontrolled select would keep showing the old one. */}
              <select
                key={view.status}
                defaultValue={view.status}
                onChange={(e) =>
                  start(async () => {
                    const status = e.target.value as CardStatus;
                    change({ status });
                    const r = await setCardStatus(slug, card.id, status);
                    if (!r.ok) setError(r.error);
                  })
                }
                className="rounded border border-edge bg-background px-1.5 py-0.5 text-xs"
              >
                {CARD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
          )}

          {(mine || isOwner) && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await deleteCard(slug, card.id, key);
                  if (!r.ok) setError(r.error);
                })
              }
              className={`${isOwner ? "" : "ml-auto"} hover:text-rose-500`}
            >
              Delete
            </button>
          )}
        </div>

        {error && (
          <p className="mt-2 text-xs text-rose-500" role="alert">
            {error}
          </p>
        )}
      </div>
    </article>
  );
}
