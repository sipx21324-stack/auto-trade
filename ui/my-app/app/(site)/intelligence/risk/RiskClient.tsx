"use client";

import { useEffect, useState } from "react";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import SkeletonWidget from "@/components/intelligence/widgets/SkeletonWidget";
import { intelligenceApi } from "@/lib/intelligence/intelligence-api";
import { fmtPct, fmtUsd, pnlTone } from "@/lib/intelligence/format";
import type { IntelRisk } from "@/lib/intelligence/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

export default function RiskClient() {
  const { lang } = useLanguage();
  const [risk, setRisk] = useState<IntelRisk | null>(null);

  useEffect(() => {
    void intelligenceApi.risk().then(setRisk).catch(() => setRisk(null));
  }, []);

  const rows = risk
    ? [
        [t(lang, "intel.risk.currentDd"), fmtPct(risk.currentDrawdownPct)],
        [t(lang, "intel.risk.maxDd"), fmtPct(risk.maxDrawdownPct)],
        [t(lang, "intel.risk.daily"), fmtUsd(risk.dailyPnl), pnlTone(risk.dailyPnl)],
        [t(lang, "intel.risk.weekly"), fmtUsd(risk.weeklyPnl), pnlTone(risk.weeklyPnl)],
        [t(lang, "intel.risk.exposure"), fmtUsd(risk.exposure)],
        [t(lang, "intel.risk.margin"), fmtUsd(risk.marginUsed)],
        [t(lang, "intel.risk.leverage"), `${risk.leverage}×`],
        [
          t(lang, "intel.risk.liq"),
          risk.liquidationDistancePct != null
            ? fmtPct(risk.liquidationDistancePct)
            : "—",
        ],
        [t(lang, "intel.home.riskScore"), String(risk.riskScore)],
      ]
    : [];

  return (
    <IntelligenceShell
      title={t(lang, "intel.risk.title")}
      subtitle={t(lang, "intel.risk.sub")}
    >
      {!risk ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonWidget key={i} />
          ))}
        </div>
      ) : (
        <>
          <div className="mb-4 inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0c0c0e] px-4 py-3">
            <span className="text-[12px] text-zinc-500">
              {t(lang, "intel.risk.label")}
            </span>
            <span
              className={`text-[14px] font-semibold uppercase ${
                risk.riskLabel === "high"
                  ? "text-rose-400"
                  : risk.riskLabel === "medium"
                    ? "text-amber-300"
                    : "text-brand-400"
              }`}
            >
              {t(lang, `intel.risk.${risk.riskLabel}`)}
            </span>
            <span className="font-mono text-white">{risk.riskScore}/100</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map(([label, value, cls]) => (
              <div
                key={String(label)}
                className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4"
              >
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                  {label}
                </p>
                <p
                  className={`mt-2 font-mono text-xl font-semibold ${cls ?? "text-white"}`}
                >
                  {value}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </IntelligenceShell>
  );
}
