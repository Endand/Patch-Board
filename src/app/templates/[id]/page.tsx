import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentAccount } from "@/lib/auth";
import { groupSections, type Section } from "@/lib/cards";
import {
  canEditTemplate,
  loadTemplate,
  templateSections,
} from "@/lib/template-data";
import { SectionManager } from "@/components/SectionManager";
import { TagManager } from "@/components/TagManager";
import { addTag } from "@/app/tags/actions";
import { tagsFor } from "@/lib/tags";
import {
  addTemplateSection,
  deleteTemplateSection,
  moveTemplateSection,
  renameTemplateSection,
} from "../actions";
import { TemplateDetails } from "./TemplateDetails";
import { NewTemplateForm } from "../NewTemplateForm";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const template = await loadTemplate((await params).id);
  return { title: template?.name ?? "Template" };
}

export default async function TemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const account = await currentAccount();
  if (!account) {
    redirect(`/account/sign-in?next=${encodeURIComponent(`/templates/${id}`)}`);
  }

  const template = await loadTemplate(id);
  // A private template is only visible to its owner.
  if (
    !template ||
    (!template.is_public && template.owner_user_id !== account.id)
  ) {
    notFound();
  }

  const sections = await templateSections(template.id);
  const editable = canEditTemplate(template, account.id);
  const templateTags = (await tagsFor("template", template.id)).map((t) => ({
    id: t.id,
    name: t.name,
    color: t.color,
    customColor: t.customColor,
  }));

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <Link href="/templates" className="text-sm text-muted hover:text-foreground">
        &larr; Templates
      </Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">
        {template.name}
      </h1>
      <p className="mt-1 mb-8 text-sm text-muted">
        {sections.length} sections. Changes apply to boards created from now on;
        boards that already exist keep their own sections.
      </p>

      {editable ? (
        <div className="space-y-8">
          <TemplateDetails
            id={template.id}
            name={template.name}
            description={template.description}
            isPublic={template.is_public}
          />
          <SectionManager
            title="Sections"
            description="These are copied onto every new board made from this template."
            sections={sections}
            actions={{
              add: addTemplateSection.bind(null, template.id),
              rename: renameTemplateSection.bind(null, template.id),
              move: moveTemplateSection.bind(null, template.id),
              remove: deleteTemplateSection.bind(null, template.id),
            }}
          />
          <TagManager
            idPrefix="pb-template-tags"
            description="Copied onto every new board made from this template, unless the board's organization already has a tag of the same name."
            tags={templateTags}
            add={addTag.bind(null, "template", template.id)}
          />
        </div>
      ) : (
        <div className="space-y-8">
          <section className="panel p-5">
            <h2 className="mb-1 text-lg font-medium">Make your own version</h2>
            <p className="mb-4 text-sm text-muted">
              This template is shared, so only its owner can change it. Copy it
              to get one you can edit.
            </p>
            <NewTemplateForm
              sources={[{ id: template.id, name: template.name }]}
              defaultFrom={template.id}
            />
          </section>

          <section className="panel p-5">
            <h2 className="mb-4 text-lg font-medium">Sections</h2>
            <div className="space-y-4">
              {groupSections(sections as Section[]).map((group, i) => (
                <div key={group.name ?? `ungrouped-${i}`}>
                  {group.name && (
                    <p className="mb-1.5 text-xs font-medium uppercase tracking-widest text-muted">
                      {group.name}
                    </p>
                  )}
                  <ul className="flex flex-wrap gap-1.5">
                    {group.sections.map((s) => (
                      <li
                        key={s.id}
                        className="rounded border border-edge bg-background px-2.5 py-1 text-sm"
                      >
                        {s.name}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
