import { redirect } from "next/navigation";
import { currentAccount } from "@/lib/auth";
import {
  assignablePeople,
  handedOutBy,
  loadTodos,
  workableBoards,
} from "@/lib/todos";
import { TodoList } from "./TodoList";

export const dynamic = "force-dynamic";

export const metadata = { title: "To-do" };

export default async function TodoPage() {
  const account = await currentAccount();
  if (!account) redirect("/account/sign-in?next=%2Ftodo");

  const [entries, people, handedOut, boards] = await Promise.all([
    loadTodos(account.id),
    assignablePeople(account.id),
    handedOutBy(account.id),
    workableBoards(account.id),
  ]);
  const left = entries.filter((e) => !e.done).length;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">To-do</h1>
      <p className="mt-1 mb-8 text-sm text-muted">
        {left === 0
          ? "Nothing left to do. "
          : `${left} left. `}
        Feedback you take on from a board shows up here. Adding it marks it
        acknowledged, and ticking it off marks it fixed, on the board for
        everyone.
      </p>
      <TodoList
        entries={entries}
        people={people}
        handedOut={handedOut}
        boards={boards}
      />
    </main>
  );
}
