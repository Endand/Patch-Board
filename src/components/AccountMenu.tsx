import Link from "next/link";
import { currentAccount } from "@/lib/auth";
import { signOut } from "@/app/account/actions";
import { openTodoCount, todoEligible } from "@/lib/todos";

export async function AccountMenu() {
  const account = await currentAccount();

  if (!account) {
    return (
      <Link
        href="/account/sign-in"
        className="text-sm text-muted transition hover:text-foreground"
      >
        Sign in
      </Link>
    );
  }

  // The list is for people who work on boards; everyone else never sees it.
  const [eligible, left] = await Promise.all([
    todoEligible(account.id),
    openTodoCount(account.id),
  ]);

  return (
    <div className="flex items-center gap-3">
      {eligible && (
        <Link
          href="/todo"
          className="whitespace-nowrap text-sm text-muted transition hover:text-foreground"
        >
          To-do
          {left > 0 && (
            <span className="ml-1 rounded-full bg-accent px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-accent-contrast">
              {left}
            </span>
          )}
        </Link>
      )}
      <Link
        href="/account"
        className="hidden text-sm text-muted transition hover:text-foreground sm:inline"
        title={account.email ?? undefined}
      >
        {account.label}
      </Link>
      <form action={signOut}>
        <button
          type="submit"
          className="text-sm text-muted transition hover:text-foreground"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
