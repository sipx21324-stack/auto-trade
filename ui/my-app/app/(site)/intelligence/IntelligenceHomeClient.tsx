"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import IntelligenceShell from "@/components/intelligence/IntelligenceShell";
import EquityCurve from "@/components/intelligence/charts/EquityCurve";
import SkeletonWidget from "@/components/intelligence/widgets/SkeletonWidget";
import { intelligenceApi } from "@/lib/intelligence/intelligence-api";
import { fmtPct, fmtUsd, pnlTone } from "@/lib/intelligence/format";
import type {
  IntelAgent,
  IntelInsight,
  IntelPerformance,
  IntelRisk,
  IntelSummary,
} from "@/lib/intelligence/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

function Card({
  label,
  value,
  sub,
  valueClass,
}: {
  label: string;
  value: string;
  sub?: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
        {label}
      </p>
      <p
        className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${valueClass ?? "text-white"}`}
      >
        {value}
      </p>
      {sub ? <p className="mt-1 text-[12px] text-zinc-500">{sub}</p> : null}
    </div>
  );
}

export default function IntelligenceHomeClient() {
  const { lang } = useLanguage();
  const [summary, setSummary] = useState<IntelSummary | null>(null);
  const [perf, setPerf] = useState<IntelPerformance | null>(null);
  const [risk, setRisk] = useState<IntelRisk | null>(null);
  const [agents, setAgents] = useState<IntelAgent[] | null>(null);
  const [insights, setInsights] = useState<IntelInsight[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [s, p, r, a, i] = await Promise.all([
          intelligenceApi.summary(),
          intelligenceApi.performance(),
          intelligenceApi.risk(),
          intelligenceApi.agents(),
          intelligenceApi.insights(),
        ]);
        if (cancelled) return;
        setSummary(s);
        setPerf(p);
        setRisk(r);
        setAgents(a.agents);
        setInsights(i.insights);
      } catch {
        if (!cancelled) setError(t(lang, "intel.error"));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lang]);

  return (
    <IntelligenceShell
      title={t(lang, "intel.home.title")}
      subtitle={t(lang, "intel.home.sub")}
    >
      {error ? (
        <p className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[13px] text-rose-300">
          {error}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {!summary ? (
          Array.from({ length: 6 }).map((_, i) => (
            <SkeletonWidget key={i} className="h-28" />
          ))
        ) : (
          <>
            <Card
              label={t(lang, "intel.home.netWorth")}
              value={fmtUsd(summary.netWorth)}
              sub={`${summary.accounts} ${t(lang, "intel.home.accounts")}`}
            />
            <Card
              label={t(lang, "intel.home.todayPnl")}
              value={fmtUsd(summary.todayPnl)}
              valueClass={pnlTone(summary.todayPnl)}
            />
            <Card
              label={t(lang, "intel.home.monthlyReturn")}
              value={fmtPct(summary.monthlyReturn)}
              sub={fmtUsd(summary.monthlyPnl)}
              valueClass={pnlTone(summary.monthlyReturn)}
            />
            <Card
              label={t(lang, "intel.home.openPositions")}
              value={String(summary.openPositions)}
              sub={`${summary.pendingOrders} ${t(lang, "intel.home.pending")}`}
            />
            <Card
              label={t(lang, "intel.home.aiStatus")}
              value={summary.aiStatus}
              sub={t(lang, "intel.home.growth", {
                n: fmtPct(summary.growthPct),
              })}
            />
            <Card
              label={t(lang, "intel.home.riskScore")}
              value={String(summary.riskScore)}
              sub={
                summary.riskScore >= 70
                  ? t(lang, "intel.risk.high")
                  : summary.riskScore >= 40
                    ? t(lang, "intel.risk.medium")
                    : t(lang, "intel.risk.low")
              }
              valueClass={
                summary.riskScore >= 70
                  ? "text-rose-400"
                  : summary.riskScore >= 40
                    ? "text-amber-300"
                    : "text-brand-400"
              }
            />
          </>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-white">
              {t(lang, "intel.home.equity")}
            </h2>
            <Link
              href="/intelligence/performance"
              className="text-[12px] text-brand-400 hover:underline"
            >
              {t(lang, "intel.more")}
            </Link>
          </div>
          {!perf ? (
            <SkeletonWidget className="mt-3 h-[220px]" />
          ) : (
            <EquityCurve
              points={perf.equityCurve}
              valueKey="equity"
              empty={t(lang, "intel.emptyChart")}
            />
          )}
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-white">
              {t(lang, "intel.home.risk")}
            </h2>
            <Link
              href="/intelligence/risk"
              className="text-[12px] text-brand-400 hover:underline"
            >
              {t(lang, "intel.more")}
            </Link>
          </div>
          {!risk ? (
            <SkeletonWidget className="mt-3 h-[220px]" />
          ) : (
            <dl className="mt-4 space-y-3 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">{t(lang, "intel.risk.currentDd")}</dt>
                <dd className="font-mono text-rose-300">
                  {fmtPct(risk.currentDrawdownPct)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">{t(lang, "intel.risk.maxDd")}</dt>
                <dd className="font-mono text-rose-300">
                  {fmtPct(risk.maxDrawdownPct)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">{t(lang, "intel.risk.exposure")}</dt>
                <dd className="font-mono text-white">{fmtUsd(risk.exposure)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">{t(lang, "intel.risk.leverage")}</dt>
                <dd className="font-mono text-white">{risk.leverage}×</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">{t(lang, "intel.risk.liq")}</dt>
                <dd className="font-mono text-zinc-300">
                  {risk.liquidationDistancePct != null
                    ? fmtPct(risk.liquidationDistancePct)
                    : "—"}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-white">
              {t(lang, "intel.home.agents")}
            </h2>
            <Link
              href="/intelligence/agents"
              className="text-[12px] text-brand-400 hover:underline"
            >
              {t(lang, "intel.more")}
            </Link>
          </div>
          {!agents ? (
            <SkeletonWidget className="mt-3 h-40" />
          ) : (
            <ul className="mt-3 divide-y divide-white/[0.05]">
              {agents.slice(0, 5).map((a) => (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
                >
                  <div>
                    <p className="font-medium text-white">{a.name}</p>
                    <p className="text-[11px] text-zinc-500">
                      {a.trades} {t(lang, "intel.trades")} · {a.winrate}% WR
                    </p>
                  </div>
                  <p className={`font-mono ${pnlTone(a.profit)}`}>
                    {fmtUsd(a.profit)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#0c0c0e] p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-semibold text-white">
              {t(lang, "intel.home.insights")}
            </h2>
            <Link
              href="/intelligence/insights"
              className="text-[12px] text-brand-400 hover:underline"
            >
              {t(lang, "intel.more")}
            </Link>
          </div>
          {!insights ? (
            <SkeletonWidget className="mt-3 h-40" />
          ) : (
            <ul className="mt-3 space-y-2.5">
              {insights.slice(0, 4).map((ins) => (
                <li
                  key={ins.id}
                  className={`rounded-lg border px-3 py-2.5 text-[13px] leading-relaxed ${
                    ins.tone === "positive"
                      ? "border-brand-500/20 bg-brand-500/5 text-zinc-300"
                      : ins.tone === "warning"
                        ? "border-amber-500/20 bg-amber-500/5 text-zinc-300"
                        : "border-white/[0.06] bg-white/[0.02] text-zinc-400"
                  }`}
                >
                  {ins.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </IntelligenceShell>
  );
}
