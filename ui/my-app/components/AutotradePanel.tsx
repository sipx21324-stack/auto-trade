"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  fetchActiveSignalByResolution,
  fetchSignalProfitHistory,
  computeSignalPnlPercentage,
  computeSignalPnlR,
  type AutotradeSignal,
  type SignalResolution,
} from "@/lib/signals";
import { LoadingState, ErrorState } from "@/components/ui";
import ProfitChart from "@/components/signals/ProfitChart";
import { PRODUCT_TIMEFRAME } from "@/lib/timeframe-store";
import { useSignalEvents, type SignalAlarm } from "@/lib/useSignalEvents";
import { useLivePrice } from "@/lib/useLivePrice";
import { useLanguage } from "@/lib/i18n/context";
import { t, type Lang } from "@/lib/i18n/register";

export type { AutotradeSignal };

/**
 * Right-rail signal desk — Bitcoin 30m autotrade only.
 */
export default function AutotradePanel({
  onSignalsLoaded,
}: {
  onSignalsLoaded?: (
    signals: AutotradeSignal[],
    timeframe: SignalResolution,
  ) => void;
}) {
  const { lang } = useLanguage();
  const tf = PRODUCT_TIMEFRAME as SignalResolution;
  const [signal, setSignal] = useState<AutotradeSignal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profitHistory, setProfitHistory] = useState<number[]>([0]);
  const lastId = useRef<number | null>(null);
  const { confirmedSignals, signalExiteds, alarms } = useSignalEvents();
  const livePrice = useLivePrice();

  const alarm = alarms.find((a) => a.resolution === tf) ?? null;
  const markPrice = livePrice;
  const pnlPct = signal
    ? computeSignalPnlPercentage(signal, markPrice)
    : null;
  const pnlR = signal ? computeSignalPnlR(signal, markPrice) : null;

  const loadProfitFor = useCallback(async (signalId: number) => {
    try {
      const h = await fetchSignalProfitHistory(signalId);
      if (h.length) setProfitHistory(h);
    } catch {
      /* best-effort */
    }
  }, []);

  const fetchSignals = useCallback(async () => {
    try {
      const res = await fetchActiveSignalByResolution(tf);
      setSignal(res);

      if (res && res.id !== lastId.current) {
        lastId.current = res.id;
        setProfitHistory([0]);
        void loadProfitFor(res.id);
      } else if (res && res.id === lastId.current) {
        void loadProfitFor(res.id);
      } else if (!res) {
        lastId.current = null;
        setProfitHistory([0]);
      }

      setError(null);
    } catch {
      setError(t(lang, "signal.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [tf, lang, loadProfitFor]);

  useEffect(() => {
    void fetchSignals();
    // Faster poll so chart overlays + P&L path refresh quickly
    const a = setInterval(() => void fetchSignals(), 5_000);
    return () => clearInterval(a);
  }, [fetchSignals]);

  const confirmedCountRef = useRef(0);
  useEffect(() => {
    if (confirmedSignals.length > confirmedCountRef.current) {
      confirmedCountRef.current = confirmedSignals.length;
      void fetchSignals();
    }
  }, [confirmedSignals, fetchSignals]);

  const exitedCountRef = useRef(0);
  useEffect(() => {
    if (signalExiteds.length > exitedCountRef.current) {
      exitedCountRef.current = signalExiteds.length;
      lastId.current = null;
      setSignal(null);
      setProfitHistory([0]);
      void fetchSignals();
    }
  }, [signalExiteds, fetchSignals]);

  useEffect(() => {
    onSignalsLoaded?.(signal ? [signal] : [], tf);
  }, [signal, tf, onSignalsLoaded]);

  if (loading) return <LoadingState label={t(lang, "signal.loading")} />;
  if (error) return <ErrorState message={error} />;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface">
      <div className="flex items-center justify-between border-b border-border-subtle px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold tracking-wide text-foreground">
            BTCUSDT
          </span>
        </div>
        {signal && (
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              signal.signalType === "BUY" ? "bg-profit-500" : "bg-loss-500"
            }`}
          />
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto scroll-thin p-3">
        {alarm && <AlarmBanner alarm={alarm} lang={lang} />}

        {signal ? (
          <ActiveSignalHero
            signal={signal}
            pnlPct={pnlPct}
            pnlR={pnlR}
            markPrice={markPrice}
            alarming={!!alarm}
            lang={lang}
          />
        ) : (
          <EmptySignal lang={lang} />
        )}

        {signal && <LevelsRow signal={signal} lang={lang} />}

        {signal && profitHistory.length >= 1 && (
          <div className="overflow-hidden rounded-lg border border-border-subtle/60">
            <div className="flex items-center justify-between px-2.5 pt-2">
              <span className="text-[10px] font-medium uppercase tracking-wider text-muted">
                {t(lang, "signal.pnlPath")}
              </span>
              {pnlPct != null && (
                <span
                  className={`text-[11px] font-bold tabular-nums ${
                    pnlPct >= 0 ? "text-profit-500" : "text-loss-500"
                  }`}
                >
                  {pnlPct >= 0 ? "+" : ""}
                  {pnlPct.toFixed(2)}%
                </span>
              )}
            </div>
            <div className="h-28 px-1 pb-1">
              <ProfitChart
                data={
                  profitHistory.length === 1 && pnlPct != null
                    ? [profitHistory[0] ?? 0, pnlPct]
                    : profitHistory
                }
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function AlarmBanner({ alarm, lang }: { alarm: SignalAlarm; lang: Lang }) {
  const isBuy = alarm.signalType === "BUY";
  return (
    <div className="animate-pulse rounded-lg border border-brand-500/40 bg-brand-500/10 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 animate-ping rounded-full bg-accent-500" />
        <span className="text-[11px] font-bold text-brand-300">
          {t(lang, "signal.alarmTitle")}
        </span>
        <span
          className={`ms-auto rounded px-1.5 py-0.5 text-[9px] font-bold ${
            isBuy
              ? "bg-profit-500/20 text-profit-500"
              : "bg-loss-500/20 text-loss-500"
          }`}
        >
          → {alarm.signalType}
        </span>
      </div>
      <p className="mt-1 text-[10px] text-brand-200/70">
        {t(lang, "signal.alarmHint")}
      </p>
    </div>
  );
}

function formatPrice(v: number | null | undefined, digits = 2): string {
  if (v == null || !Number.isFinite(Number(v))) return "—";
  return Number(v).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function ActiveSignalHero({
  signal,
  pnlPct,
  pnlR,
  markPrice,
  alarming,
  lang,
}: {
  signal: AutotradeSignal;
  pnlPct: number | null;
  pnlR: number | null;
  markPrice: number | null;
  alarming: boolean;
  lang: Lang;
}) {
  const buy = signal.signalType === "BUY";
  return (
    <div
      className={`rounded-xl border px-3 py-3 ${
        buy
          ? "border-profit-500/30 bg-profit-500/5"
          : "border-loss-500/30 bg-loss-500/5"
      } ${alarming ? "opacity-80" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p
            className={`text-lg font-bold tracking-wide ${
              buy ? "text-profit-500" : "text-loss-500"
            }`}
          >
            {signal.signalType}
          </p>
          <p className="mt-0.5 text-[10px] text-muted">
            #{signal.id}
          </p>
        </div>
        <div className="text-end">
          <p
            className={`text-lg font-bold tabular-nums ${
              (pnlPct ?? 0) >= 0 ? "text-profit-500" : "text-loss-500"
            }`}
          >
            {pnlPct == null
              ? "—"
              : `${pnlPct >= 0 ? "+" : ""}${pnlPct.toFixed(2)}%`}
          </p>
          {pnlR != null && (
            <p className="text-[10px] tabular-nums text-muted">
              {pnlR >= 0 ? "+" : ""}
              {pnlR.toFixed(2)}R
            </p>
          )}
        </div>
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-muted">
        <span>
          {t(lang, "signal.entry")}{" "}
          <span className="tabular-nums text-foreground">
            ${formatPrice(signal.entryPrice)}
          </span>
        </span>
        <span>
          {t(lang, "signal.mark")}{" "}
          <span className="tabular-nums text-foreground">
            ${formatPrice(markPrice)}
          </span>
        </span>
      </div>
    </div>
  );
}

function LevelsRow({
  signal,
  lang,
}: {
  signal: AutotradeSignal;
  lang: Lang;
}) {
  const cells = [
    { label: t(lang, "signal.sl"), value: `$${formatPrice(signal.stopLoss)}` },
    {
      label: t(lang, "signal.max"),
      value:
        signal.maxFavorableR != null
          ? `${Number(signal.maxFavorableR).toFixed(2)}R`
          : "—",
    },
    {
      label: t(lang, "signal.exit"),
      value: signal.exitPrice ? `$${formatPrice(signal.exitPrice)}` : "—",
    },
  ];
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {cells.map((c) => (
        <div
          key={c.label}
          className="rounded-lg bg-surface-sunken/70 px-2 py-2 text-center"
        >
          <p className="text-[9px] font-medium uppercase tracking-wider text-muted">
            {c.label}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold tabular-nums text-foreground">
            {c.value}
          </p>
        </div>
      ))}
    </div>
  );
}

function EmptySignal({ lang }: { lang: Lang }) {
  return (
    <div className="rounded-xl border border-dashed border-border-subtle px-4 py-8 text-center">
      <p className="text-sm font-medium text-foreground/80">
        {t(lang, "signal.emptyTitle")}
      </p>
      <p className="mt-1 text-[11px] text-muted">
        {t(lang, "signal.emptyHint")}
      </p>
    </div>
  );
}
