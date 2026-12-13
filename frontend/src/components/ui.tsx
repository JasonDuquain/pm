"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import clsx from "clsx";
import { CloseIcon } from "@/components/icons";
import type { Label, LabelColor, Priority } from "@/lib/kanban";

export const inputClass =
  "w-full rounded-lg border border-[var(--navy-dark)]/20 bg-white px-3 py-2 text-sm text-[var(--navy-dark)] outline-none transition focus:border-[var(--primary-blue)] disabled:bg-[var(--surface)]";

export const primaryButtonClass =
  "whitespace-nowrap rounded-lg bg-[var(--secondary-purple)] px-3 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60";

export const secondaryButtonClass =
  "flex items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--navy-dark)]/15 bg-white px-3 py-2 text-sm font-semibold text-[var(--navy-dark)] transition hover:border-[var(--primary-blue)] hover:text-[var(--primary-blue)] disabled:cursor-not-allowed disabled:opacity-50";

export const iconButtonClass =
  "shrink-0 rounded-md p-1.5 text-[var(--gray-text)] transition hover:bg-[var(--secondary-purple)]/10 hover:text-[var(--secondary-purple)] disabled:opacity-40";

export const panelClass = "rounded-xl border border-[var(--stroke)] bg-white p-5";

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong. Please try again.";

export const ErrorText = ({ children }: { children: ReactNode }) =>
  children ? (
    <p role="alert" className="text-sm font-semibold text-[var(--secondary-purple)]">
      {children}
    </p>
  ) : null;

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block text-sm font-semibold text-[var(--navy-dark)]">
    <span className="mb-1 block">{label}</span>
    {children}
  </label>
);

export const SectionTitle = ({ children }: { children: ReactNode }) => (
  <h3 className="font-display text-base font-semibold text-[var(--navy-dark)]">{children}</h3>
);

export const PageMessage = ({ title, children }: { title: string; children?: ReactNode }) => (
  <main className="mx-auto flex min-h-[60vh] max-w-xl items-center px-6">
    <section className={clsx(panelClass, "w-full p-8 text-center")}>
      <h1 className="font-display text-2xl font-semibold text-[var(--navy-dark)]">{title}</h1>
      <div className="mt-3 flex flex-col items-center gap-4 text-sm text-[var(--gray-text)]">
        {children}
      </div>
    </section>
  </main>
);

type DialogProps = {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
};

/** A modal window. Render it to open it, and stop rendering it when onClose is called. */
export const Dialog = ({ title, onClose, wide = false, children }: DialogProps) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!ref.current?.open) {
      ref.current?.showModal();
    }
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      className={clsx(
        "m-auto max-h-[90dvh] w-[calc(100vw-2rem)] overflow-y-auto rounded-xl bg-white p-5 text-[var(--navy-dark)] shadow-[var(--shadow)] backdrop:bg-[var(--navy-dark)]/40",
        wide ? "max-w-3xl" : "max-w-lg"
      )}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 id={titleId} className="min-w-0 break-words font-display text-xl font-semibold">
          {title}
        </h2>
        <button
          type="button"
          onClick={() => ref.current?.close()}
          aria-label="Close"
          className={iconButtonClass}
        >
          <CloseIcon />
        </button>
      </div>
      {children}
    </dialog>
  );
};

export const Avatar = ({ name }: { name: string }) => {
  const words = name.trim().split(/\s+/);
  const initials = words.length > 1 ? words[0][0] + words[words.length - 1][0] : name.slice(0, 2);
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--navy-dark)] text-[11px] font-semibold uppercase text-white ring-2 ring-white"
    >
      {initials}
    </span>
  );
};

const LABEL_CLASSES: Record<LabelColor, string> = {
  red: "bg-red-100 text-red-800",
  orange: "bg-amber-100 text-amber-900",
  green: "bg-emerald-100 text-emerald-900",
  blue: "bg-sky-100 text-sky-900",
  purple: "bg-purple-100 text-purple-900",
  gray: "bg-slate-200 text-slate-800",
};

export const LabelChip = ({ label }: { label: Label }) => (
  <span
    className={clsx(
      "max-w-full truncate rounded px-1.5 py-0.5 text-xs font-semibold",
      LABEL_CLASSES[label.color]
    )}
  >
    {label.name}
  </span>
);

const PRIORITY_CLASSES: Record<Exclude<Priority, "none">, string> = {
  low: "border-slate-300 text-slate-600",
  medium: "border-[var(--primary-blue)] text-sky-800",
  high: "border-[var(--accent-yellow)] text-amber-900",
  urgent: "border-red-600 bg-red-600 text-white",
};

export const PriorityBadge = ({ priority }: { priority: Priority }) =>
  priority === "none" ? null : (
    <span
      className={clsx(
        "rounded border px-1.5 py-0.5 text-xs font-semibold capitalize",
        PRIORITY_CLASSES[priority]
      )}
    >
      {priority}
    </span>
  );
