import { computeSignalPnlPercentage, computeSignalPnlR, type AutotradeSignal } from "@/lib/signals";

/** Grid of entry/SL/max-R/P&L metrics for the active signal. */
export default function TradeMetrics({
  signal,
  currentPrice,
}: {
  signal: AutotradeSignal | null;
  currentPrice: number | null;
}) {
  const entry = signal?.entryPrice ? Number(signal.entryPrice) : null;
  const sl = signal?.stopLoss ? Number(signal.stopLoss) : null;
  const pnlPct = signal ? computeSignalPnlPercentage(signal, currentPrice) : null;
  const pnlR = signal ? computeSignalPnlR(signal, currentPrice) : null;
  const storedMfe =
    signal?.maxFavorableR != null ? Number(signal.maxFavorableR) : 0;
  const liveMfe = pnlR != null && pnlR > 0 ? pnlR : 0;
  const maxR = Math.max(storedMfe, liveMfe);

  const metrics = [
    { label: "Entry", value: entry ? `$${entry.toLocaleString()}` : "—" },
    { label: "Stop Loss", value: sl ? `$${sl.toLocaleString()}` : "—" },
    {
      label: "Max (R)",
      value: `+${maxR.toFixed(2)}R`,
      color: maxR > 0 ? "text-profit-500" : "",
    },
    {
      label: "P&L (R)",
      value: pnlR != null ? `${pnlR >= 0 ? "+" : ""}${pnlR.toFixed(2)}R` : "—",
      color: pnlR != null ? (pnlR >= 0 ? "text-profit-500" : "text-loss-500") : "",
    },
    {
      label: "P&L %",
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
