"use client";

import {
  createContext,
  useContext,
  useOptimistic,
  type ReactNode,
} from "react";

const HideRow = createContext<(() => void) | null>(null);

/**
 * A list row that can disappear the moment something inside it is removed,
 * instead of waiting for the server. It is hidden rather than dropped, so if
 * the server refuses, it comes back with its error message still in place.
 */
export function OptimisticRow({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const [gone, hide] = useOptimistic(false, () => true);
  return (
    <li className={gone ? "hidden" : className}>
      <HideRow.Provider value={() => hide(null)}>{children}</HideRow.Provider>
    </li>
  );
}

/**
 * Hides the surrounding OptimisticRow. Call it inside the same transition as
 * the server action; outside a row it does nothing.
 */
export function useHideRow(): () => void {
  return useContext(HideRow) ?? noop;
}

function noop() {}
