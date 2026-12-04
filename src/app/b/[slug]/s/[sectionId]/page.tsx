import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/supabase";
import {
  canRead,
  canTakeOn,
  canWrite,
  grantFor,
  isOwner,
  loadBoard,
} from "@/lib/access";
import type { Card, Section } from "@/lib/cards";
import { CardComposer } from "@/components/CardComposer";
import { SectionCards } from "@/components/SectionCards";
import { currentAccount } from "@/lib/auth";
import { boardTeam, takersFor, todoCardIds } from "@/lib/todos";
import { tagsForBoard } from "@/lib/tags";
import { PasswordGate } from "@/components/PasswordGate";
import { ClearSection } from "@/components/ClearSection";

export const dynamic = "force-dynamic";

export default async function SectionPage({
  params,
}: {
  params: Promise<{ slug: string; sectionId: string }>;
}) {
  const { slug, sectionId } = await params;

  const board = await loadBoard(slug);
  if (!board) notFound();

  const grant = await grantFor(board);

  if (!canRead(grant)) {
    return (
      <main className="mx-auto w-full max-w-lg px-6 py-20">
        <PasswordGate slug={slug} boardName={board.name} reason="read" />
      </main>
    );
  }

  const { data: section } = await db
    .from("sections")
    .select("id, group_name, name, position, is_hidden")
    .eq("id", sectionId)
    .eq("board_id", board.id)
    .maybeSingle<Section>();
  if (!section) notFound();

  const { data: allSections } = await db
    .from("sections")
    .select("id, group_name, name, position, is_hidden")
    .eq("board_id", board.id)
    .order("position");

  const { data: cardRows } = await db
    .from("cards")
    .select(
      "id, section_id, type, status, title, body, media_url, author_name, author_key, vote_count, created_at, updated_at, tag_id",
    )
    .eq("section_id", section.id)
    .order("vote_count", { ascending: false })
    .order("created_at", { ascending: false });

  const cards = (cardRows ?? []) as Card[];
  const writable = canWrite(grant);
  const tags = (await tagsForBoard(board)).map((t) => ({
    id: t.id,
    name: t.name,
    color: t.color,
  }));

  // A to-do list belongs to an account, so an admin who unlocked the board
  // with its owner secret rather than signing in does not get one.
  const account = await currentAccount();
  const canTake = account ? await canTakeOn(board, account.id) : false;
  const todoIds =
    account && canTake ? await todoCardIds(account.id, board.id) : null;

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12">
      <Link
        href={`/b/${slug}`}
        className="text-sm text-muted hover:text-foreground"
      >
        &larr; {board.name}
      </Link>

      <header className="mt-3 mb-7 border-b border-edge pb-6">
        {section.group_name && (
          <p className="mb-1 text-xs font-medium uppercase tracking-widest text-muted">
            {section.group_name}
          </p>
        )}
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">
            {section.name}
          </h1>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted">
              {cards.length} {cards.length === 1 ? "note" : "notes"}
            </p>
            {isOwner(grant) && (
              <ClearSection
                slug={slug}
                sectionId={section.id}
                sectionName={section.name}
                count={cards.length}
              />
            )}
          </div>
        </div>
      </header>

      <div className="mb-8">
        {writable ? (
          <CardComposer
            slug={slug}
            sectionId={section.id}
            sectionName={section.name}
            fields={{
              authorName: board.author_name_mode,
              body: board.body_mode,
              mediaUrl: board.media_url_mode,
            }}
            tags={tags}
          />
        ) : (
          <PasswordGate slug={slug} boardName={board.name} reason="write" />
        )}
      </div>

      {cards.length === 0 ? (
        <div className="panel px-6 py-12 text-center">
          <p className="font-medium">Nothing here yet</p>
          <p className="mt-1 text-sm text-muted">
            {writable
              ? "Be the first to leave feedback on this one."
              : "Unlock the board above to post the first note."}
          </p>
        </div>
      ) : (
        <SectionCards
          viewKey={`${slug}:${section.id}`}
          slug={slug}
          cards={cards}
          sections={(allSections ?? []) as Section[]}
          tags={tags}
          canVote={writable}
          isOwner={isOwner(grant)}
          canTag={isOwner(grant) || canTake}
          takers={
            isOwner(grant) || canTake
              ? await takersFor(board.id, account?.id ?? null)
              : {}
          }
          todoIds={todoIds}
          team={isOwner(grant) ? await boardTeam(board) : []}
        />
      )}
    </main>
  );
}
