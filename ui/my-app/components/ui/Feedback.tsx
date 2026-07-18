import type { ReactNode } from "react";

/** Centered spinner + label used for every "loading panel" state. */
export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface p-4 text-sm text-muted">
      <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
      </svg>
      {label}
    </div>
  );
}

/** Inline error banner, replaces the many hand-rolled rose boxes. */
export function ErrorState({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-loss-500/20 bg-loss-500/10 p-4 text-sm text-loss-600 dark:text-loss-400">
      {message}
    </div>
  );
}

/** Empty-state placeholder with optional icon + call to action. */
export function EmptyState({
  title,
  hint,
  icon,
  action,
}: {
  title: string;
  hint?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border-strong px-4 py-6 text-center">
      {icon && <div className="text-muted">{icon}</div>}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      {action}
    </div>
  );
}
