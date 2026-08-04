"use client";

import { useEffect, useState } from "react";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import SkeletonWidget from "@/components/intelligence/widgets/SkeletonWidget";
import { intelligenceApi } from "@/lib/intelligence/intelligence-api";
import { fmtUsd, pnlTone } from "@/lib/intelligence/format";
import type { IntelAnalytics } from "@/lib/intelligence/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function BarList({
  title,
  rows,
}: {
  title: string;
  rows: Array<{ label: string; pnl: number; trades: number }>;
}) {
  const max = Math.max(...rows.map((r) => Math.abs(r.pnl)), 1);
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4">
      <h2 className="mb-3 text-[13px] font-semibold text-white">{title}</h2>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.label}>
            <div className="mb-0.5 flex justify-between text-[11px]">
              <span className="text-zinc-400">
                {r.label}{" "}
                <span className="text-zinc-600">({r.trades})</span>
              </span>
              <span className={`font-mono ${pnlTone(r.pnl)}`}>
                {fmtUsd(r.pnl)}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
              <div
                className={`h-full rounded-full ${r.pnl >= 0 ? "bg-brand-500" : "bg-rose-500"}`}
                style={{ width: `${(Math.abs(r.pnl) / max) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AnalyticsClient() {
  const { lang } = useLanguage();
  const [data, setData] = useState<IntelAnalytics | null>(null);

  useEffect(() => {
    void intelligenceApi.analytics().then(setData).catch(() => setData(null));
  }, []);

  return (
    <IntelligenceShell
      title={t(lang, "intel.analytics.title")}
      subtitle={t(lang, "intel.analytics.sub")}
    >
      {!data ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonWidget key={i} className="h-64" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <BarList
            title={t(lang, "intel.analytics.byHour")}
            rows={data.byHour
              .filter((h) => h.trades > 0)
              .map((h) => ({
                label: `${String(h.hour).padStart(2, "0")}:00 UTC`,
                pnl: h.pnl,
                trades: h.trades,
              }))}
          />
          <BarList
            title={t(lang, "intel.analytics.byWeekday")}
            rows={data.byWeekday.map((d) => ({
              label: WEEKDAYS[d.weekday] ?? String(d.weekday),
              pnl: d.pnl,
              trades: d.trades,
            }))}
          />
          <BarList
            title={t(lang, "intel.analytics.bySymbol")}
            rows={data.bySymbol.slice(0, 12).map((s) => ({
              label: s.symbol,
              pnl: s.pnl,
              trades: s.trades,
            }))}
          />
          <BarList
            title={t(lang, "intel.analytics.byStrategy")}
            rows={data.byStrategy.map((s) => ({
              label: s.strategy,
              pnl: s.pnl,
              trades: s.trades,
            }))}
          />
          <BarList
            title={t(lang, "intel.analytics.byMonth")}
            rows={data.byMonth.map((m) => ({
              label: m.month,
              pnl: m.pnl,
              trades: m.trades,
            }))}
          />
          <BarList
            title={t(lang, "intel.analytics.byExchange")}
            rows={data.byExchange.map((e) => ({
              label: e.exchange,
              pnl: e.pnl,
              trades: e.trades,
            }))}
          />
        </div>
      )}
    </IntelligenceShell>
  );
}
