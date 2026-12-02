import "server-only";
import { db } from "@/lib/supabase";

/**
 * Ordering rules for a list of grouped sections, shared by any table that
 * stores them: a template's sections today, a board's could use it too.
 *
 * Group headings are runs of neighbouring sections with the same group name,
 * so a section is only in a group if it physically sits with the others.
 * Everything here rewrites positions from scratch, which also straightens out
 * any gaps left by earlier deletes.
 */
type Row = { id: string; group_name: string | null; position: number };

export type SectionTable = {
  table: "template_sections" | "sections";
  /** Column holding the parent's id. */
  parent: "template_id" | "board_id";
  parentId: string;
};

async function ordered({ table, parent, parentId }: SectionTable): Promise<Row[]> {
  const { data } = await db
    .from(table)
    .select("id, group_name, position")
    .eq(parent, parentId)
    .order("position");
  return (data ?? []) as Row[];
}

async function writeOrder(t: SectionTable, order: Row[]) {
  for (const [position, row] of order.entries()) {
    if (row.position !== position) {
      await db.from(t.table).update({ position }).eq("id", row.id);
    }
  }
}

/** Put a section at the end of its group's run, or the end of the list. */
export async function placeWithGroup(
  t: SectionTable,
  sectionId: string,
  group: string | null,
) {
  const order = await ordered(t);
  const moving = order.find((r) => r.id === sectionId);
  if (!moving) return;

  const rest = order.filter((r) => r.id !== sectionId);
  const last = group ? rest.map((r) => r.group_name).lastIndexOf(group) : -1;
  await writeOrder(
    t,
    last === -1
      ? [...rest, moving]
      : [...rest.slice(0, last + 1), moving, ...rest.slice(last + 1)],
  );
}

/** Swap a section with its neighbour. */
export async function moveOne(
  t: SectionTable,
  sectionId: string,
  direction: "up" | "down",
) {
  const order = await ordered(t);
  const i = order.findIndex((r) => r.id === sectionId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i === -1 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  await writeOrder(t, order);
}

export async function nextPosition(t: SectionTable): Promise<number> {
  const order = await ordered(t);
  return (order.at(-1)?.position ?? -1) + 1;
}
