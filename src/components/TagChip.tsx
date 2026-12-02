import type { CSSProperties, ReactNode } from "react";

/** The inline style that gives a tag pill its colour. */
export const tagStyle = (color: string) =>
  ({ "--tag": color }) as CSSProperties;

/** A tag shown on a card: coloured dot, #name. */
export function TagChip({
  name,
  color,
  size = "sm",
  children,
}: {
  name: string;
  color: string;
  size?: "sm" | "xs";
  children?: ReactNode;
}) {
  return (
    <span
      style={tagStyle(color)}
      className={`tag-pill inline-flex items-center gap-1.5 rounded-md ${
        size === "xs" ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs"
      }`}
    >
      <span aria-hidden className="tag-dot size-1.5 rounded-full" />#{name}
      {children}
    </span>
  );
}
