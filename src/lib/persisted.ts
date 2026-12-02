"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

/**
 * A piece of view state that survives leaving the page: filter choices,
 * "hide empty sections" and the like. Kept in this browser only; it is a
 * preference, not data.
 *
 * Read through useSyncExternalStore rather than an effect, so the first
 * render matches the server (which has no stored value) and the saved choice
 * applies straight after, with no cascading render.
 */
const listeners = new Map<string, Set<() => void>>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function subscribe(key: string, listener: () => void) {
  let set = listeners.get(key);
  if (!set) listeners.set(key, (set = new Set()));
  set.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === key) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    set!.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Blocked storage: the choice still applies, it just will not be kept.
  }
  for (const listener of listeners.get(key) ?? []) listener();
}

/** A JSON value stored under `key`, falling back to `fallback`. */
export function usePersisted<T>(
  key: string,
  fallback: T,
): [T, (next: T | ((prev: T) => T)) => void] {
  // The raw string is the snapshot: strings compare by value, so the store
  // does not report a change on every render.
  const raw = useSyncExternalStore(
    useCallback((l: () => void) => subscribe(key, l), [key]),
    () => read(key),
    () => null,
  );

  const value = useMemo<T>(() => {
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
    // `fallback` is a literal at each call site; re-reading on it would
    // allocate a new value every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw]);

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      const resolved =
        typeof next === "function"
          ? (next as (prev: T) => T)(value)
          : next;
      write(key, JSON.stringify(resolved));
    },
    [key, value],
  );

  return [value, set];
}
