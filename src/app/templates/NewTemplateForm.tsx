"use client";

import { useActionState } from "react";
import { createTemplate, type TemplateResult } from "./actions";

export function NewTemplateForm({
  sources,
  defaultFrom = "",
}: {
  sources: { id: string; name: string }[];
  defaultFrom?: string;
}) {
  const [state, action, pending] = useActionState<
    TemplateResult | null,
    FormData
  >(createTemplate, null);

  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className="block min-w-0 flex-1" htmlFor="pb-new-template-name">
        <span className="mb-1.5 block text-sm font-medium">Name</span>
        <input
          id="pb-new-template-name"
          name="name"
          required
          maxLength={80}
          placeholder="Smash Fighter (Echo)"
          className="w-full rounded border border-edge bg-background px-3 py-2 text-sm outline-none focus:border-edge-strong"
        />
      </label>
      <label className="block min-w-0 flex-1" htmlFor="pb-new-template-from">
        <span className="mb-1.5 block text-sm font-medium">Start from</span>
        <select
          id="pb-new-template-from"
          name="from"
          defaultValue={defaultFrom}
          className="w-full rounded border border-edge bg-background px-3 py-2 text-sm"
        >
          <option value="">Blank</option>
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              Copy of {s.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="btn-primary rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50"
      >
        {pending ? "Creating..." : "Create"}
      </button>
      {state && !state.ok && (
        <p className="w-full text-sm text-rose-500" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
