import { computeSignalPnlPercentage, type AutotradeSignal } from "@/lib/signals";

/** Grid of entry/SL/TP/R:R/P&L metrics for the active signal. */
export default function TradeMetrics({
  signal,
  currentPrice,
}: {
  signal: AutotradeSignal | null;
  currentPrice: number | null;
}) {
  const entry = signal?.entryPrice ? Number(signal.entryPrice) : null;
  const sl = signal?.stopLoss ? Number(signal.stopLoss) : null;
  const tp = signal?.takeProfit ? Number(signal.takeProfit) : null;
  const rr = signal?.riskRewardRatio ? Number(signal.riskRewardRatio) : null;
  const pnlPct = signal ? computeSignalPnlPercentage(signal, currentPrice) : null;

  const metrics = [
    { label: "Entry", value: entry ? `$${entry.toLocaleString()}` : "—" },
    { label: "Stop Loss", value: sl ? `$${sl.toLocaleString()}` : "—" },
    { label: "Take Profit", value: tp ? `$${tp.toLocaleString()}` : "—" },
    { label: "R:R", value: rr ? `1:${rr}` : "—" },
    {
      label: "P&L",
      value: pnlPct != null ? `${pnlPct >= 0 ? "+" : ""}${pnlPct.toFixed(2)}%` : "—",
      color: pnlPct != null ? (pnlPct >= 0 ? "text-profit-500" : "text-loss-500") : "",
    },
  ];

  return (
    <div className="flex flex-wrap gap-2">
      {metrics.map((m) => (
        <div key={m.label} className="rounded-lg border border-border-subtle bg-surface px-3 py-2">
          <p className="text-[10px] font-medium text-muted">{m.label}</p>
          <p className={`mt-0.5 text-sm font-semibold tabular ${m.color || "text-foreground"}`}>
            {m.value}
          </p>
        </div>
      ))}
    </div>
  );
}
