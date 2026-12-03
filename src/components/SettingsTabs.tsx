import Link from "next/link";
import type { ReactNode } from "react";

export type SettingsTab = {
  id: string;
  label: string;
  hint: string;
  count?: number;
  /** Set apart at the bottom of the menu, for permanent actions. */
  apart?: boolean;
};

/**
 * The frame shared by board and organization settings: a menu of tabs at the
 * side (a swipeable strip on phones) and one tab's content at a time. Each
 * tab has its own address, so a link can open straight onto it.
 */
export function SettingsTabs({
  back,
  title,
  subtitle,
  baseHref,
  tabs,
  current,
  children,
}: {
  back: { href: string; label: string };
  title: string;
  subtitle?: ReactNode;
  /** The settings page's own address, without a tab. */
  baseHref: string;
  tabs: SettingsTab[];
  current: string;
  children: ReactNode;
}) {
  const active = tabs.find((t) => t.id === current) ?? tabs[0];

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-12">
      <Link
        href={back.href}
        className="text-sm text-muted hover:text-foreground"
      >
        &larr; {back.label}
      </Link>
      <div className="mt-3 mb-8">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-[13rem_minmax(0,1fr)]">
        <nav
          aria-label={title}
          className="min-w-0 md:sticky md:top-6 md:self-start"
        >
          <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-col md:overflow-visible md:px-0 md:pb-0">
            {tabs.map((t, i) => {
              const on = t.id === active.id;
              return (
                <li
                  key={t.id}
                  className={`shrink-0 ${t.apart ? "md:mt-3 md:border-t md:border-edge md:pt-3" : ""}`}
                >
                  <Link
                    href={i === 0 ? baseHref : `${baseHref}?tab=${t.id}`}
                    scroll={false}
                    aria-current={on ? "page" : undefined}
                    className={`flex items-center justify-between gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition ${
                      on
                        ? "bg-surface font-medium text-foreground ring-1 ring-edge"
                        : "text-muted hover:bg-surface hover:text-foreground"
                    }`}
                  >
                    {t.label}
                    {t.count !== undefined && (
                      <span className="text-xs tabular-nums text-muted">
                        {t.count}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0">
          <header className="mb-5">
            <h2 className="text-xl font-semibold tracking-tight">
              {active.label}
            </h2>
            <p className="mt-0.5 text-sm text-muted">{active.hint}</p>
          </header>
          {children}
        </div>
      </div>
    </main>
  );
}

/** Picks the tab a page was asked for, falling back to the first. */
export function pickTab(
  tabs: SettingsTab[],
  asked: string | undefined,
): string {
  return tabs.some((t) => t.id === asked) ? (asked as string) : tabs[0].id;
}
