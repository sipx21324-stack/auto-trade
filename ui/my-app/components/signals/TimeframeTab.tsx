import type { AutotradeSignal } from "@/lib/signals";

/** Tab button used to switch between the 5m/30m signal streams. */
export default function TimeframeTab({
  label,
  active,
  signal,
  onClick,
}: {
  label: string;
  active: boolean;
  signal?: AutotradeSignal;
  onClick: () => void;
}) {
  const isBuy = signal?.signalType === "BUY";
  const hasSignal = !!signal;

  return (
    <button
      onClick={onClick}
      className={`relative flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
        active
          ? "border-brand-500/30 bg-brand-500/10 text-brand-600 dark:text-brand-400"
          : "border-border-subtle bg-surface text-muted hover:border-border-strong hover:text-foreground"
      }`}
    >
      <span>{label}</span>
      {hasSignal && (
        <span className={`h-2 w-2 rounded-full ${isBuy ? "bg-profit-500" : "bg-loss-500"}`} />
      )}
    </button>
  );
}
