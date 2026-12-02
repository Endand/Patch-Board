import { redirect } from "next/navigation";
import { currentAccount } from "@/lib/auth";
import {
  administeredOrgs,
  loadTemplate,
  visibleTemplates,
} from "@/lib/template-data";
import { NewBoardForm } from "./NewBoardForm";

export const dynamic = "force-dynamic";

export default async function NewBoardPage({
  searchParams,
}: {
  searchParams: Promise<{ org?: string }>;
}) {
  const account = await currentAccount();
  if (!account) redirect("/account/sign-in?next=%2Fnew");

  const { org } = await searchParams;
  const [visible, orgs] = await Promise.all([
    visibleTemplates(account.id),
    administeredOrgs(account.id),
  ]);

  // An organization's default may be another admin's private template. It
  // is still usable for boards in that organization, so offer it.
  const extra = await Promise.all(
    orgs
      .map((o) => o.default_template_id)
      .filter((id): id is string => Boolean(id))
      .filter((id) => !visible.some((t) => t.id === id))
      .map((id) => loadTemplate(id)),
  );
  const templates = [...visible, ...extra.filter((t) => t !== null)].map(
    (t) => ({ id: t.id, name: t.name, description: t.description }),
  );
  const initialOrg = orgs.some((o) => o.slug === org) ? (org as string) : "";

  return (
    <main className="mx-auto w-full max-w-xl px-6 py-14">
      <h1 className="text-2xl font-semibold tracking-tight">New board</h1>
      <p className="mt-2 text-sm text-muted">
        The board will belong to {account.label}. Anyone can read and post on
        it without an account.
      </p>
      <div className="mt-6">
        <NewBoardForm
          templates={templates}
          orgs={orgs.map((o) => ({
            slug: o.slug,
            name: o.name,
            default_template_id: o.default_template_id,
          }))}
          initialOrg={initialOrg}
        />
      </div>
    </main>
  );
}
