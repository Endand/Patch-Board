"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createBoard, type CreateResult } from "./actions";

type Template = { id: string; name: string; description: string | null };
type Org = { slug: string; name: string; default_template_id: string | null };

const VISIBILITY = [
  {
    value: "public",
    label: "Public",
    hint: "Anyone can read and post. No password.",
  },
  {
    value: "protected",
    label: "Read only public",
    hint: "Anyone can read. The password is needed to post.",
  },
  {
    value: "private",
    label: "Private",
    hint: "The password is needed to see the board at all.",
  },
];

export function NewBoardForm({
  templates,
  orgs,
  initialOrg = "",
}: {
  templates: Template[];
  /** Organizations this person administers, the only ones they can add to. */
  orgs: Org[];
  initialOrg?: string;
}) {
  const [visibility, setVisibility] = useState("public");
  const [org, setOrg] = useState(initialOrg);

  // An organization's default wins when it is chosen, and choosing a
  // different organization moves to that one's default. Picking a template
  // by hand afterwards still sticks for this board.
  const defaultFor = (slug: string) =>
    orgs.find((o) => o.slug === slug)?.default_template_id ?? null;
  const fallback = templates[0]?.id ?? "";
  const [template, setTemplate] = useState(
    defaultFor(initialOrg) ?? fallback,
  );
  const [state, action, pending] = useActionState<CreateResult | null, FormData>(
    createBoard,
    null,
  );

  if (state?.ok) {
    return (
      <div className="panel p-5">
        <h2 className="font-medium">Board created</h2>
        <p className="mt-2 text-sm text-muted">
          The board belongs to your account, so you do not need this to
          moderate. Keep it anyway as a recovery code: it is hashed in the
          database and cannot be shown again.
        </p>
        <p className="mt-3 rounded border border-edge bg-background px-3 py-2 font-mono text-lg">
          {state.ownerSecret}
        </p>
        <Link
          href={`/b/${state.slug}`}
          className="mt-4 inline-block btn-primary rounded-lg px-4 py-2 text-sm font-medium"
        >
          Open the board
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <Field label="Name">
        <input
          name="name"
          required
          maxLength={80}
          placeholder="Raiden"
          className="w-full rounded border border-edge bg-background px-3 py-2 text-sm outline-none focus:border-edge-strong"
        />
      </Field>

      <Field label="Subtitle" hint="Optional">
        <input
          name="subtitle"
          maxLength={120}
          placeholder="Metal Gear Rising"
          className="w-full rounded border border-edge bg-background px-3 py-2 text-sm outline-none focus:border-edge-strong"
        />
      </Field>

      {orgs.length > 0 && (
        <Field label="Organization" hint="Optional">
          <select
            id="pb-new-org"
            name="org"
            value={org}
            onChange={(e) => {
              setOrg(e.target.value);
              setTemplate(defaultFor(e.target.value) ?? template);
            }}
            className="w-full rounded border border-edge bg-background px-3 py-2 text-sm"
          >
            <option value="">None, a board on its own</option>
            {orgs.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.name}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field
        label="Template"
        hint={
          org && defaultFor(org) === template
            ? "This organization's default"
            : undefined
        }
      >
        <select
          id="pb-new-template"
          name="template"
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          className="w-full rounded border border-edge bg-background px-3 py-2 text-sm"
        >
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <Link
          href="/templates"
          className="mt-1.5 inline-block text-xs text-muted underline-offset-2 hover:underline"
        >
          Make or edit templates
        </Link>
      </Field>

      <fieldset>
        <legend className="mb-1.5 block text-sm font-medium">Visibility</legend>
        <div className="space-y-1.5">
          {VISIBILITY.map((option) => (
            <label
              key={option.value}
              className="flex cursor-pointer gap-2.5 rounded border border-edge bg-surface p-2.5"
            >
              <input
                type="radio"
                name="visibility"
                value={option.value}
                checked={visibility === option.value}
                onChange={(e) => setVisibility(e.target.value)}
                className="mt-0.5 accent-current"
              />
              <span>
                <span className="block text-sm font-medium">
                  {option.label}
                </span>
                <span className="block text-xs text-muted">{option.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {visibility !== "public" && (
        <Field label="Board password" hint="Shared with contributors">
          <input
            name="password"
            type="text"
            required
            autoComplete="off"
            className="w-full rounded border border-edge bg-background px-3 py-2 text-sm outline-none focus:border-edge-strong"
          />
        </Field>
      )}

      {state && !state.ok && (
        <p className="text-sm text-rose-500" role="alert">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="btn-primary rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-50"
      >
        {pending ? "Creating..." : "Create board"}
      </button>
    </form>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">
        {label}
        {hint && (
          <span className="ml-2 font-normal text-xs text-muted">{hint}</span>
        )}
      </span>
      {children}
    </label>
  );
}
