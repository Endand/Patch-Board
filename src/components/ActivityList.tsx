import Link from "next/link";
import { formatDate } from "@/lib/cards";
import type { ActivityEntry } from "@/lib/activity";

/** "3 min ago" for the last week, then the date. Worked out on the server. */
function when(iso: string, now: number): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return days === 1 ? "yesterday" : `${days} days ago`;
  return formatDate(iso);
}

/** Which kind of change, as a small mark beside the entry. */
function mark(action: string): { glyph: string; danger?: boolean } {
  if (action.includes("delete") || action.includes("clear")) {
    return { glyph: "✕", danger: true };
  }
  if (action.includes("remove") || action.includes("release")) {
    return { glyph: "−", danger: true };
  }
  if (action.includes("add") || action === "todo.take") return { glyph: "+" };
  if (action.includes("owner")) return { glyph: "★" };
  if (action.startsWith("card.status") || action.startsWith("todo")) {
    return { glyph: "✓" };
  }
  return { glyph: "•" };
}

export function ActivityList({
  entries,
  now,
  showBoard = false,
}: {
  entries: ActivityEntry[];
  /** The time the page was drawn, so every entry is measured from the same moment. */
  now: number;
  /** In an organization's history, say which board each entry was on. */
  showBoard?: boolean;
}) {
  if (entries.length === 0) {
    return (
      <p className="panel px-5 py-8 text-center text-sm text-muted">
        Nothing yet. Status changes, edits, deletions and changes to who has
        access will be listed here as they happen.
      </p>
    );
  }

  return (
    <ol className="panel divide-y divide-edge">
      {entries.map((e) => {
        const m = mark(e.action);
        return (
          <li key={e.id} className="flex gap-3 px-4 py-3 text-sm">
            <span
              aria-hidden
              className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-[11px] ${
                m.danger
                  ? "border-rose-500/40 text-rose-500"
                  : "border-edge text-muted"
              }`}
            >
              {m.glyph}
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-words">
                <span className="font-medium">{e.actor}</span>{" "}
                <span className="text-muted">
                  {e.summary[0].toLowerCase() + e.summary.slice(1)}
                </span>
              </p>
              <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted">
                <time dateTime={e.createdAt} title={formatDate(e.createdAt)}>
                  {when(e.createdAt, now)}
                </time>
                {showBoard && e.boardSlug && (
                  <Link
                    href={`/b/${e.boardSlug}`}
                    className="hover:text-foreground hover:underline"
                  >
                    {e.boardName}
                  </Link>
                )}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
