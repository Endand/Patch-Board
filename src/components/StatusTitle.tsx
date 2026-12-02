import { STATUS_LABEL, type CardStatus } from "@/lib/cards";

/**
 * A card title that shows where the feedback stands.
 *
 * Fixed is struck through: done, nothing left to read. Acknowledged gets a
 * check: seen and accepted, still to do. Won't fix gets a no-entry mark and is
 * dimmed: read and deliberately declined, which is different from done, so it
 * is not struck through. Open is left plain.
 *
 * The mark is paired with a hidden label, so the status survives for screen
 * readers and in greyscale rather than living in styling alone.
 */
export function StatusTitle({
  title,
  status,
}: {
  title: string;
  status: CardStatus;
}) {
  if (status === "open") return <>{title}</>;

  const label = <span className="sr-only">({STATUS_LABEL[status]}) </span>;

  if (status === "fixed") {
    return (
      <span title="Fixed" className="text-muted line-through decoration-1">
        {label}
        {title}
      </span>
    );
  }

  if (status === "acknowledged") {
    return (
      <span title="Acknowledged">
        <span aria-hidden className="mr-1 font-semibold text-accent">
          ✓
        </span>
        {label}
        {title}
      </span>
    );
  }

  return (
    <span title="Won't fix" className="text-muted italic">
      <span aria-hidden className="mr-1 not-italic">
        ⊘
      </span>
      {label}
      {title}
    </span>
  );
}
