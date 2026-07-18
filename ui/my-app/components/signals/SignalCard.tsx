import { Badge } from "@/components/ui";
import { computeSignalPnlPercentage, type AutotradeSignal } from "@/lib/signals";

/** Compact summary of the active signal: direction, timeframe, entry, P&L. */
export default function SignalCard({
  signal,
  currentPrice,
}: {
  signal: AutotradeSignal | null;
  currentPrice: number | null;
}) {
  if (!signal) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-border-subtle bg-surface p-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-muted">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M20 12H4" />
          </svg>
        </div>
        <div className="min-w-0 flex-1">
          <span className="text-xs font-semibold text-muted">No active signal</span>
        </div>
      </div>
    );
  }

  const isBuy = signal.signalType === "BUY";
  const time = new Date(signal.timestamp);
  const pnlPct = computeSignalPnlPercentage(signal, currentPrice);

  return (
    <div
      className={`flex items-center gap-3 rounded-lg border p-3 transition-colors ${
        isBuy
          ? "border-profit-500/20 bg-profit-500/5 hover:bg-profit-500/10"
          : "border-loss-500/20 bg-loss-500/5 hover:bg-loss-500/10"
      }`}
    >
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
          isBuy
            ? "bg-profit-500/20 text-profit-600 dark:text-profit-400"
            : "bg-loss-500/20 text-loss-600 dark:text-loss-400"
        }`}
      >
        {isBuy ? (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
          </svg>
        ) : (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className={`text-xs font-bold ${isBuy ? "text-profit-600 dark:text-profit-400" : "text-loss-600 dark:text-loss-400"}`}>
            {signal.signalType}
          </span>
          <Badge tone="neutral">{signal.resolution === "5" ? "5m" : "30m"}</Badge>
          {pnlPct != null && (
            <Badge tone={pnlPct >= 0 ? "profit" : "loss"}>
              {pnlPct >= 0 ? "+" : ""}
              {pnlPct.toFixed(2)}%
            </Badge>
          )}
        </div>
        <p className="mt-0.5 truncate text-xs text-muted tabular">
          {signal.entryPrice ? `$${Number(signal.entryPrice).toLocaleString()}` : "—"} &middot;{" "}
          {time.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false })}
        </p>
      </div>
    </div>
  );
}
