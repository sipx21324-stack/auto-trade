"use client";

import { useEffect, useState } from "react";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import SkeletonWidget from "@/components/intelligence/widgets/SkeletonWidget";
import { intelligenceApi } from "@/lib/intelligence/intelligence-api";
import { fmtPct, fmtUsd, pnlTone } from "@/lib/intelligence/format";
import type { IntelStatistics } from "@/lib/intelligence/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

export default function StatisticsClient() {
  const { lang } = useLanguage();
  const [stats, setStats] = useState<IntelStatistics | null>(null);

  useEffect(() => {
    void intelligenceApi.statistics().then(setStats).catch(() => setStats(null));
  }, []);

  const items = stats
    ? [
        ["Win Rate", fmtPct(stats.winRate)],
        ["Loss Rate", fmtPct(stats.lossRate)],
        ["Expectancy", fmtUsd(stats.expectancy)],
        ["Avg RR", stats.averageRr.toFixed(2)],
        ["Profit Factor", stats.profitFactor.toFixed(2)],
        ["Recovery Factor", stats.recoveryFactor.toFixed(2)],
        ["Sharpe*", stats.sharpe.toFixed(2)],
        ["Sortino*", stats.sortino.toFixed(2)],
        ["Calmar*", stats.calmar.toFixed(2)],
        ["Volatility", stats.volatility.toFixed(2)],
        ["Largest Win", fmtUsd(stats.largestWin), pnlTone(stats.largestWin)],
        ["Largest Loss", fmtUsd(stats.largestLoss), pnlTone(stats.largestLoss)],
        ["Consec. Wins", String(stats.consecutiveWins)],
        ["Consec. Losses", String(stats.consecutiveLosses)],
        ["Avg Hold (h)", stats.averageHoldHours.toFixed(2)],
        ["Max DD", fmtPct(stats.maxDrawdownPct), "text-rose-300"],
        ["Growth", fmtPct(stats.growthPct), pnlTone(stats.growthPct)],
        ["Cum. PnL", fmtUsd(stats.cumulativePnl), pnlTone(stats.cumulativePnl)],
        ["Trades", String(stats.trades)],
        ["Commission", fmtUsd(stats.commission)],
        ["Funding Fee", fmtUsd(stats.fundingFee)],
        ["Slippage", fmtUsd(stats.slippage)],
      ]
    : [];

  return (
    <IntelligenceShell
      title={t(lang, "intel.stats.title")}
      subtitle={t(lang, "intel.stats.sub")}
    >
      {!stats ? (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <SkeletonWidget key={i} />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map(([label, value, cls]) => (
              <div
                key={String(label)}
                className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4"
              >
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                  {label}
                </p>
                <p
                  className={`mt-2 font-mono text-lg font-semibold ${cls ?? "text-white"}`}
                >
                  {value}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[11px] text-zinc-600">
            {t(lang, "intel.stats.note")}
          </p>
        </>
      )}
    </IntelligenceShell>
  );
}
