"use client";

import Link from "next/link";
import { useActionState } from "react";
import { setOrgDefaultTemplate, type OrgResult } from "../../actions";

export function OrgDefaultTemplate({
  slug,
  current,
  templates,
}: {
  slug: string;
  current: string | null;
  templates: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<OrgResult | null, FormData>(
    (prev, formData) => setOrgDefaultTemplate(slug, prev, formData),
    null,
  );

  return (
    <section className="panel p-5">
      <h2 className="mb-1 text-lg font-medium">Default template</h2>
      <p className="mb-4 text-sm text-muted">
        What a new board made in this organization starts with. It is preselected
        when creating a board here, and can still be changed for that one board.
        Existing boards are not affected.
      </p>
      <form action={action} className="flex flex-wrap items-center gap-2">
        <select
          id="pb-org-default-template"
          name="template_id"
          defaultValue={current ?? ""}
          className="min-w-0 flex-1 rounded border border-edge bg-background px-3 py-2 text-sm"
        >
          <option value="">No default</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={pending}
          className="btn-primary rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50"
        >
          {pending ? "Saving..." : "Save"}
        </button>
      </form>
      {state && (
        <p
          className={`mt-2 text-sm ${state.ok ? "text-muted" : "text-rose-500"}`}
          role={state.ok ? "status" : "alert"}
        >
          {state.ok ? state.message : state.error}
        </p>
      )}
      <p className="mt-3 text-xs text-muted">
        Need a different layout?{" "}
        <Link href="/templates" className="underline underline-offset-2">
          Make or copy a template
        </Link>
        .
      </p>
    </section>
  );
}
