"use client";

import { useActionState, useState, useTransition } from "react";
import { deleteTemplate, updateTemplate, type TemplateResult } from "../actions";

export function TemplateDetails({
  id,
  name,
  description,
  isPublic,
}: {
  id: string;
  name: string;
  description: string | null;
  isPublic: boolean;
}) {
  const [state, action, pending] = useActionState<
    TemplateResult | null,
    FormData
  >((prev, formData) => updateTemplate(id, prev, formData), null);

  const [confirming, setConfirming] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, startDelete] = useTransition();

  return (
    <section className="panel p-5">
      <h2 className="mb-4 text-lg font-medium">Details</h2>
      <form action={action} className="space-y-3">
        <label className="block" htmlFor="pb-template-name">
          <span className="mb-1.5 block text-sm font-medium">Name</span>
          <input
            id="pb-template-name"
            name="name"
            defaultValue={name}
            required
            maxLength={80}
            className="w-full rounded border border-edge bg-background px-3 py-2 text-sm outline-none focus:border-edge-strong"
          />
        </label>
        <label className="block" htmlFor="pb-template-description">
          <span className="mb-1.5 block text-sm font-medium">
            Description
            <span className="ml-2 text-xs font-normal text-muted">Optional</span>
          </span>
          <input
            id="pb-template-description"
            name="description"
            defaultValue={description ?? ""}
            maxLength={160}
            className="w-full rounded border border-edge bg-background px-3 py-2 text-sm outline-none focus:border-edge-strong"
          />
        </label>
        <label className="flex items-start gap-2 text-sm" htmlFor="pb-template-public">
          <input
            id="pb-template-public"
            type="checkbox"
            name="is_public"
            defaultChecked={isPublic}
            className="mt-0.5 accent-current"
          />
          <span>
            Share with everyone
            <span className="block text-xs text-muted">
              Anyone signed in can make boards from it and copy it. Only you
              can change it.
            </span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="btn-primary rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-50"
          >
            {pending ? "Saving..." : "Save details"}
          </button>
          {state && (
            <span
              className={`text-sm ${state.ok ? "text-muted" : "text-rose-500"}`}
              role={state.ok ? "status" : "alert"}
            >
              {state.ok ? state.message : state.error}
            </span>
          )}
        </div>
      </form>

      <div className="mt-6 border-t border-edge pt-4 text-sm">
        {confirming ? (
          <span className="flex flex-wrap items-center gap-3">
            <span className="text-muted">
              Delete this template? Boards already made from it are not
              affected.
            </span>
            <button
              type="button"
              disabled={deleting}
              onClick={() =>
                startDelete(async () => {
                  const result = await deleteTemplate(id);
                  if (result && !result.ok) setDeleteError(result.error);
                })
              }
              className="font-medium text-rose-500 disabled:opacity-50"
            >
              {deleting ? "Deleting..." : "Yes, delete"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="text-muted hover:text-foreground"
            >
              Cancel
            </button>
            {deleteError && <span className="text-rose-500">{deleteError}</span>}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="text-muted transition hover:text-rose-500"
          >
            Delete template
          </button>
        )}
      </div>
    </section>
  );
}
