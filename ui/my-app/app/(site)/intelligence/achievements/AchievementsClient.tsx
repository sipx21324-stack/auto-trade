"use client";

import { useEffect, useState } from "react";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import { intelligenceApi } from "@/lib/intelligence/intelligence-api";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const BADGES = [
  { id: "first", key: "intel.ach.first", rule: (n: number) => n >= 1 },
  { id: "100", key: "intel.ach.hundred", rule: (n: number) => n >= 100 },
  { id: "profit", key: "intel.ach.profit", rule: (_n: number, p: number) => p > 0 },
  { id: "green", key: "intel.ach.green", rule: () => false },
  { id: "roi", key: "intel.ach.roi", rule: () => false },
  { id: "zerodd", key: "intel.ach.zerodd", rule: () => false },
] as const;

export default function AchievementsClient() {
  const { lang } = useLanguage();
  const [trades, setTrades] = useState(0);
  const [pnl, setPnl] = useState(0);

  useEffect(() => {
    void Promise.all([
      intelligenceApi.statistics(),
      intelligenceApi.summary(),
    ])
      .then(([s, sum]) => {
        setTrades(s.trades);
        setPnl(sum.cumulativePnl);
      })
      .catch(() => undefined);
  }, []);

  return (
    <IntelligenceShell
      title={t(lang, "intel.ach.title")}
      subtitle={t(lang, "intel.ach.sub")}
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {BADGES.map((b) => {
          const unlocked = b.rule(trades, pnl);
          return (
            <div
              key={b.id}
              className={`rounded-2xl border p-5 ${
                unlocked
                  ? "border-brand-500/30 bg-brand-500/5"
                  : "border-white/[0.06] bg-[#0c0c0e] opacity-60"
              }`}
            >
              <p className="text-2xl" aria-hidden>
                {unlocked ? "◆" : "◇"}
              </p>
              <h2 className="mt-2 text-[14px] font-semibold text-white">
                {t(lang, b.key)}
              </h2>
              <p className="mt-1 text-[12px] text-zinc-500">
                {unlocked
                  ? t(lang, "intel.ach.unlocked")
                  : t(lang, "intel.ach.locked")}
              </p>
            </div>
          );
        })}
      </div>
    </IntelligenceShell>
  );
}
