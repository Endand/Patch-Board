"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * A box asking someone to confirm before something is removed. Render it
 * while the question is being asked. Escape, Cancel or a click outside all
 * back out; Cancel has the focus, so a stray Enter does nothing.
 */
export function ConfirmDialog({
  title,
  confirmLabel,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-lg border border-edge bg-surface p-0 text-foreground backdrop:bg-black/50"
    >
      <div className="p-5">
        <h2 id={titleId} className="font-medium">
          {title}
        </h2>
        <div className="mt-2 break-words text-sm text-muted">{children}</div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-edge px-3 py-1.5 text-sm"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onConfirm();
            }}
            className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
