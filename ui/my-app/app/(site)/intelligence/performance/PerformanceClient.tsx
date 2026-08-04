"use client";

import { useEffect, useState } from "react";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import EquityCurve from "@/components/intelligence/charts/EquityCurve";
import SkeletonWidget from "@/components/intelligence/widgets/SkeletonWidget";
import { intelligenceApi } from "@/lib/intelligence/intelligence-api";
import { fmtPct, fmtUsd, pnlTone } from "@/lib/intelligence/format";
import type { IntelPerformance } from "@/lib/intelligence/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

export default function PerformanceClient() {
  const { lang } = useLanguage();
  const [data, setData] = useState<IntelPerformance | null>(null);

  useEffect(() => {
    void intelligenceApi.performance().then(setData).catch(() => setData(null));
  }, []);

  return (
    <IntelligenceShell
      title={t(lang, "intel.perf.title")}
      subtitle={t(lang, "intel.perf.sub")}
    >
      {!data ? (
        <div className="grid gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonWidget key={i} />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [t(lang, "intel.perf.equity"), fmtUsd(data.endingEquity)],
              [t(lang, "intel.perf.growth"), fmtPct(data.growthPct), pnlTone(data.growthPct)],
              [t(lang, "intel.perf.maxDd"), fmtPct(data.maxDrawdownPct), "text-rose-300"],
              [t(lang, "intel.perf.cagr"), fmtPct(data.cagr), pnlTone(data.cagr)],
            ].map(([label, value, cls]) => (
              <div
                key={String(label)}
                className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4"
              >
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">
                  {label}
                </p>
                <p className={`mt-2 font-mono text-xl font-semibold ${cls ?? "text-white"}`}>
                  {value}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4 lg:col-span-1">
              <h2 className="text-[13px] font-semibold text-white">
                {t(lang, "intel.perf.equityCurve")}
              </h2>
              <EquityCurve points={data.equityCurve} valueKey="equity" />
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4">
              <h2 className="text-[13px] font-semibold text-white">
                {t(lang, "intel.perf.balanceCurve")}
              </h2>
              <EquityCurve
                points={data.balanceCurve}
                valueKey="balance"
                color="#3b82f6"
              />
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4">
              <h2 className="text-[13px] font-semibold text-white">
                {t(lang, "intel.perf.ddCurve")}
              </h2>
              <EquityCurve
                points={data.drawdownCurve}
                valueKey="drawdownPct"
                color="#f6465d"
              />
            </div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4">
              <h2 className="mb-3 text-[13px] font-semibold text-white">
                {t(lang, "intel.perf.daily")}
              </h2>
              <ul className="max-h-64 space-y-1 overflow-y-auto text-[12px]">
                {data.dailyGain.slice(-30).reverse().map((d) => (
                  <li key={d.date} className="flex justify-between gap-2 py-1">
                    <span className="text-zinc-500">{d.date}</span>
                    <span className={`font-mono ${pnlTone(d.pnl)}`}>
                      {fmtUsd(d.pnl)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4">
              <h2 className="mb-3 text-[13px] font-semibold text-white">
                {t(lang, "intel.perf.monthly")}
              </h2>
              <ul className="max-h-64 space-y-1 overflow-y-auto text-[12px]">
                {data.monthlyGain.slice().reverse().map((d) => (
                  <li key={d.month} className="flex justify-between gap-2 py-1">
                    <span className="text-zinc-500">{d.month}</span>
                    <span className={`font-mono ${pnlTone(d.pnl)}`}>
                      {fmtUsd(d.pnl)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </IntelligenceShell>
  );
}
