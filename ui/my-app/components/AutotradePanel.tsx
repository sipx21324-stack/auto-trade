"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  fetchActiveSignalByResolution,
  fetchSignalProfitHistory,
  fetchProfitHistoryDebug,
  computeSignalPnlPercentage,
  type ProfitHistoryDebug,
  type AutotradeSignal,
  type SignalResolution,
} from "@/lib/signals";
import { LoadingState, ErrorState } from "@/components/ui";
import TimeframeTab from "@/components/signals/TimeframeTab";
import ProfitChart from "@/components/signals/ProfitChart";
import { useTimeframe } from "@/lib/timeframe-store";
import { useSignalEvents, type SignalAlarm } from "@/lib/useSignalEvents";
import { useLiveHeikinAshi, type LiveDebugEntry } from "@/lib/useLiveHeikinAshi";

export type { AutotradeSignal };

function formatPrice(v: number): string {
  return v.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function SignalCandleInfo({
  signal,
  label,
  resolution,
  alarm,
}: {
  signal: AutotradeSignal;
  label: string;
  resolution: string;
  alarm?: SignalAlarm | null;
}) {
  const { candle, ha, live } = useLiveHeikinAshi(resolution);

  // Backend alarm only — local HA tick flips are NOT a trade alarm
  const isAlarm = !!alarm;
  const bullish = ha != null && ha.close >= ha.open;

  if (!ha || !candle) return null;

  const currentPrice = candle.close;
  const livePnl = computeSignalPnlPercentage(signal, currentPrice);
  const isProfit = livePnl != null && livePnl >= 0;
  const isBuy = signal.signalType === "BUY";
  const alarmType = alarm?.signalType ?? (bullish ? "BUY" : "SELL");

  return (
    <div
      className={`flex flex-col gap-2 rounded-xl border p-3 transition-all duration-300 ${
        isAlarm
          ? "animate-pulse border-amber-500/50 bg-amber-500/10 shadow-[0_0_16px_rgba(245,158,11,0.25)]"
          : "border-border-subtle bg-surface"
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="rounded bg-brand-500/15 px-1.5 py-0.5 text-[10px] font-bold text-brand-600 dark:text-brand-400">
            {label}
          </span>
          {isAlarm && (
            <span className="flex items-center gap-1 rounded-full bg-amber-500/25 px-2 py-0.5 text-[10px] font-bold text-amber-400">
              <span className="h-1.5 w-1.5 animate-ping rounded-full bg-amber-400" />
              ALARM · {alarmType}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              isBuy
                ? "bg-profit-500/15 text-profit-500"
                : "bg-loss-500/15 text-loss-500"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${isBuy ? "bg-profit-500" : "bg-loss-500"}`} />
            {signal.signalType}
          </span>
          <span className="text-[10px] text-muted">#{signal.id}</span>
        </div>
        {livePnl != null && (
          <span className={`text-sm font-bold tabular-nums ${isProfit ? "text-profit-500" : "text-loss-500"}`}>
            {isProfit ? "+" : ""}
            {livePnl.toFixed(3)}%
          </span>
        )}
      </div>

      {isAlarm && (
        <p className="text-[10px] font-medium text-amber-300/80">
          HA color changing — candle not yet closed
          {alarm?.price != null ? ` · $${formatPrice(alarm.price)}` : ""}
        </p>
      )}

      {/* Live Heikin-Ashi Candle OHLC */}
      <div
        className={`flex flex-col gap-1.5 rounded-lg p-2 ${
          isAlarm
            ? "bg-amber-500/15 ring-1 ring-amber-500/30"
            : bullish
              ? "bg-profit-500/8"
              : "bg-loss-500/8"
        }`}
      >
        <div className="flex items-center justify-between">
          <span
            className={`text-[10px] font-semibold ${
              isAlarm
                ? "text-amber-400"
                : bullish
                  ? "text-profit-600"
                  : "text-loss-600"
            }`}
          >
            {isAlarm ? "HA Reversal · Alarm" : `Live HA ${bullish ? "Bullish" : "Bearish"}`}
          </span>
          <span
            className={`text-[10px] font-bold tabular-nums ${
              live ? "text-brand-500" : "text-muted"
            }`}
          >
            {live ? "LIVE" : "LAST"}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {[
            { key: "O", value: ha.open },
            { key: "H", value: ha.high },
            { key: "L", value: ha.low },
            { key: "C", value: ha.close },
          ].map((item) => (
            <div key={item.key} className="flex flex-col items-center gap-0.5">
              <span className="text-[10px] font-medium text-muted">{item.key}</span>
              <span
                className={`text-xs font-semibold tabular-nums ${
                  isAlarm
                    ? "text-amber-300"
                    : bullish
                      ? "text-profit-500"
                      : "text-loss-500"
                }`}
              >
                {formatPrice(item.value)}
              </span>
            </div>
          ))}
        </div>

        {/* Real-time Close price */}
        <div className="flex items-center justify-center gap-1.5 pt-1">
          <span className="text-[10px] text-muted">Close</span>
          <span
            className={`rounded px-1.5 py-0.5 text-sm font-bold tabular-nums ${
              isAlarm
                ? "bg-amber-500/20 text-amber-300"
                : bullish
                  ? "bg-profit-500/15 text-profit-500"
                  : "bg-loss-500/15 text-loss-500"
            }`}
          >
            ${formatPrice(candle.close)}
          </span>
          {live && (
            <span
              className={`h-1.5 w-1.5 animate-pulse rounded-full ${
                isAlarm ? "bg-amber-400" : "bg-brand-500"
              }`}
              title="Live"
            />
          )}
        </div>
      </div>
    </div>
  );
}

function LivePriceDebug({ activeResolution }: { activeResolution: string }) {
  const res1 = useLiveHeikinAshi("1");
  const res5 = useLiveHeikinAshi("5");
  const res30 = useLiveHeikinAshi("30");
  const [backendWs, setBackendWs] = useState<{ wsState: string; subscribedPairs: string[]; subscribers: number; prices: Record<string, { price: number; ageSec: number }> } | null>(null);

  useEffect(() => {
    const poll = async () => {
      try {
        const res = await fetch("/api/market/ws-status", { cache: "no-store" });
        if (res.ok) setBackendWs(await res.json());
      } catch { /* silent */ }
    };
    poll();
    const id = setInterval(poll, 5000);
    return () => clearInterval(id);
  }, []);

  const allLogs: { res: string; entries: LiveDebugEntry[] }[] = [
    { res: "1m", entries: res1.debugLog },
    { res: "5m", entries: res5.debugLog },
    { res: "30m", entries: res30.debugLog },
  ];

  const statusColor = (s: string) =>
    s === "connected"
      ? "text-profit-500"
      : s.startsWith("error") || s.startsWith("disconnected")
        ? "text-loss-500"
        : "text-warning-500";

  return (
    <details className="rounded-lg border border-brand-500/30 bg-brand-500/5">
      <summary className="cursor-pointer px-3 py-2 text-[10px] font-medium text-brand-600 select-none flex items-center gap-2">
        <span className={`inline-block h-2 w-2 rounded-full ${
          res1.live || res5.live || res30.live ? "bg-profit-500 animate-pulse" : "bg-loss-500"
        }`} />
        Live Price Debug (WS)
      </summary>
      <div className="max-h-72 overflow-y-auto px-3 pb-2 space-y-3">
        {/* Connection status grid */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          {[
            { label: "1m", status: res1.wsStatus, candle: res1.candle, ha: res1.ha, live: res1.live },
            { label: "5m", status: res5.wsStatus, candle: res5.candle, ha: res5.ha, live: res5.live },
            { label: "30m", status: res30.wsStatus, candle: res30.candle, ha: res30.ha, live: res30.live },
          ].map((r) => (
            <div key={r.label} className={`rounded-lg p-2 text-[10px] font-mono ${
              r.label === (activeResolution === "1" ? "1m" : activeResolution === "5" ? "5m" : "30m")
                ? "bg-brand-500/10 border border-brand-500/20"
                : "bg-surface"
            }`}>
              <div className="font-bold text-foreground">{r.label}</div>
              <div className={statusColor(r.status)}>{r.status}</div>
              {r.candle && (
                <div className="text-foreground/60 mt-0.5">
                  close: ${r.candle.close.toFixed(2)}
                </div>
              )}
              {r.ha && (
                <div className={r.ha.close >= r.ha.open ? "text-profit-500" : "text-loss-500"}>
                  HA: {r.ha.close >= r.ha.open ? "Bull" : "Bear"}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Backend LBank WS status */}
        {backendWs && (
          <div className={`rounded-lg p-2 text-[10px] font-mono ${
            backendWs.wsState === "OPEN" ? "bg-profit-500/10 border border-profit-500/20" : "bg-loss-500/10 border border-loss-500/20"
          }`}>
            <div className="font-bold text-foreground">Backend LBank WS</div>
            <div className={backendWs.wsState === "OPEN" ? "text-profit-500" : "text-loss-500"}>
              state: {backendWs.wsState}
            </div>
            <div className="text-foreground/60">
              pairs: {backendWs.subscribedPairs.join(", ") || "none"} | subs: {backendWs.subscribers}
            </div>
            {Object.entries(backendWs.prices).map(([sym, info]) => (
              <div key={sym} className={info.ageSec > 15 ? "text-loss-500" : "text-profit-500"}>
                {sym}: ${info.price.toFixed(2)} ({info.ageSec}s ago)
              </div>
            ))}
          </div>
        )}

        {/* Combined log stream */}
        <div className="space-y-0.5">
          {allLogs.map(({ res, entries }) =>
            entries.length > 0 ? (
              <div key={res}>
                {entries.slice(0, 15).map((e, i) => (
                  <div key={`${res}-${i}`} className="font-mono text-[9px] leading-4 text-foreground/60">
                    <span className="text-brand-500/70">[{res}]</span>{" "}
                    <span className="text-muted">{e.ts}</span>{" "}
                    <span className={
                      e.event.includes("error") || e.event.includes("empty")
                        ? "text-loss-500"
                        : e.event.includes("ok") || e.event.includes("connected") || e.event.includes("btc-price")
                          ? "text-profit-500"
                          : "text-foreground/70"
                    }>
                      {e.event}
                    </span>
                    {e.detail && <span className="text-foreground/50"> — {e.detail}</span>}
                  </div>
                ))}
              </div>
            ) : null
          )}
          {allLogs.every((l) => l.entries.length === 0) && (
            <p className="text-[10px] text-muted">No WS events yet…</p>
          )}
        </div>
      </div>
    </details>
  );
}

export default function AutotradePanel({
  onSignalsLoaded,
}: {
  onSignalsLoaded?: (signals: AutotradeSignal[], timeframe: SignalResolution) => void;
}) {
  const [activeTimeframe, setActiveTimeframe] = useTimeframe();
  const [signal1m, setSignal1m] = useState<AutotradeSignal | null>(null);
  const [signal5m, setSignal5m] = useState<AutotradeSignal | null>(null);
  const [signal30m, setSignal30m] = useState<AutotradeSignal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profitHistory1m, setProfitHistory1m] = useState<number[]>([0]);
  const [profitHistory5m, setProfitHistory5m] = useState<number[]>([0]);
  const [profitHistory30m, setProfitHistory30m] = useState<number[]>([0]);
  const [debugLog, setDebugLog] = useState<string[]>([]);
  const [dbDebug, setDbDebug] = useState<ProfitHistoryDebug | null>(null);
  const lastSignalId1mRef = useRef<number | null>(null);
  const lastSignalId5mRef = useRef<number | null>(null);
  const lastSignalId30mRef = useRef<number | null>(null);
  const { confirmedSignals, alarms } = useSignalEvents();

  const signals: Record<string, AutotradeSignal | null> = {
    "1": signal1m,
    "5": signal5m,
    "30": signal30m,
  };
  const profitHistories: Record<string, number[]> = {
    "1": profitHistory1m,
    "5": profitHistory5m,
    "30": profitHistory30m,
  };
  const activeSignal = signals[activeTimeframe];
  const profitHistory = profitHistories[activeTimeframe];

  const addDebugLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString("en-US", { hour12: false });
    setDebugLog((prev) => [`[${ts}] ${msg}`, ...prev].slice(0, 50));
  }, []);

  const fetchSignals = useCallback(async () => {
    try {
      const [res1m, res5m, res30m] = await Promise.all([
        fetchActiveSignalByResolution("1"),
        fetchActiveSignalByResolution("5"),
        fetchActiveSignalByResolution("30"),
      ]);

      setSignal1m(res1m);
      setSignal5m(res5m);
      setSignal30m(res30m);

      const allSignals = [res1m, res5m, res30m].filter(Boolean) as AutotradeSignal[];
      const map: Record<string, AutotradeSignal | null> = {
        "1": res1m,
        "5": res5m,
        "30": res30m,
      };
      const currentSignal = map[activeTimeframe];
      onSignalsLoaded?.(currentSignal ? [currentSignal] : [], activeTimeframe);

      // Detect new 1m signal
      if (res1m && res1m.id !== lastSignalId1mRef.current) {
        lastSignalId1mRef.current = res1m.id;
        setProfitHistory1m([0]);
        addDebugLog(`1m ACTIVE: #${res1m.id} ${res1m.signalType} @ $${res1m.entryPrice}`);
      } else if (!res1m && lastSignalId1mRef.current) {
        lastSignalId1mRef.current = null;
        setProfitHistory1m([0]);
        addDebugLog(`1m: No active signal`);
      }

      // Detect new 5m signal
      if (res5m && res5m.id !== lastSignalId5mRef.current) {
        lastSignalId5mRef.current = res5m.id;
        setProfitHistory5m([0]);
        addDebugLog(`5m ACTIVE: #${res5m.id} ${res5m.signalType} @ $${res5m.entryPrice}`);
      } else if (!res5m && lastSignalId5mRef.current) {
        lastSignalId5mRef.current = null;
        setProfitHistory5m([0]);
        addDebugLog(`5m: No active signal`);
      }

      // Detect new 30m signal
      if (res30m && res30m.id !== lastSignalId30mRef.current) {
        lastSignalId30mRef.current = res30m.id;
        setProfitHistory30m([0]);
        addDebugLog(`30m ACTIVE: #${res30m.id} ${res30m.signalType} @ $${res30m.entryPrice}`);
      } else if (!res30m && lastSignalId30mRef.current) {
        lastSignalId30mRef.current = null;
        setProfitHistory30m([0]);
        addDebugLog(`30m: No active signal`);
      }
    } catch (err) {
      console.error("Failed to fetch signals:", err);
      setError("Failed to load signals");
    } finally {
      setLoading(false);
    }
  }, [activeTimeframe, onSignalsLoaded, addDebugLog]);

  const fetchProfitHistory = useCallback(async () => {
    try {
      if (lastSignalId1mRef.current) {
        const history = await fetchSignalProfitHistory(lastSignalId1mRef.current);
        if (history.length > 0) {
          setProfitHistory1m(history);
          addDebugLog(`1m seq (${history.length}pts): [${history.slice(-6).map((v) => v.toFixed(3)).join(", ")}${history.length > 6 ? ", ..." : ""}]`);
        }
      }
      if (lastSignalId5mRef.current) {
        const history = await fetchSignalProfitHistory(lastSignalId5mRef.current);
        if (history.length > 0) {
          setProfitHistory5m(history);
          addDebugLog(`5m seq (${history.length}pts): [${history.slice(-6).map((v) => v.toFixed(3)).join(", ")}${history.length > 6 ? ", ..." : ""}]`);
        }
      }
      if (lastSignalId30mRef.current) {
        const history = await fetchSignalProfitHistory(lastSignalId30mRef.current);
        if (history.length > 0) {
          setProfitHistory30m(history);
          addDebugLog(`30m seq (${history.length}pts): [${history.slice(-6).map((v) => v.toFixed(3)).join(", ")}${history.length > 6 ? ", ..." : ""}]`);
        }
      }
    } catch {
      // silent — profit history polling is best-effort
    }
  }, [addDebugLog]);

  const fetchDbDebug = useCallback(async () => {
    try {
      const data = await fetchProfitHistoryDebug();
      setDbDebug(data);
      addDebugLog(`DB: ${data.totalRecords} total records, ${data.activeSignals} active signal(s)`);
    } catch {
      // silent
    }
  }, [addDebugLog]);

  useEffect(() => {
    fetchSignals();
    fetchProfitHistory();
    const sigInterval = setInterval(fetchSignals, 15000);
    const profitInterval = setInterval(fetchProfitHistory, 10000);
    return () => {
      clearInterval(sigInterval);
      clearInterval(profitInterval);
    };
  }, [fetchSignals, fetchProfitHistory]);

  // Auto-refresh when a signal-confirmed event arrives
  const confirmedCountRef = useRef(0);
  useEffect(() => {
    if (confirmedSignals.length > confirmedCountRef.current) {
      confirmedCountRef.current = confirmedSignals.length;
      fetchSignals();
    }
  }, [confirmedSignals, fetchSignals]);

  useEffect(() => {
    const map: Record<string, AutotradeSignal | null> = {
      "1": signal1m,
      "5": signal5m,
      "30": signal30m,
    };
    const currentSignal = map[activeTimeframe];
    onSignalsLoaded?.(currentSignal ? [currentSignal] : [], activeTimeframe);
  }, [activeTimeframe, signal1m, signal5m, signal30m, onSignalsLoaded]);

  if (loading) return <LoadingState label="Loading signals…" />;
  if (error) return <ErrorState message={error} />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <TimeframeTab
          label="1m"
          active={activeTimeframe === "1"}
          signal={signal1m ?? undefined}
          onClick={() => setActiveTimeframe("1")}
        />
        <TimeframeTab
          label="5m"
          active={activeTimeframe === "5"}
          signal={signal5m ?? undefined}
          onClick={() => setActiveTimeframe("5")}
        />
        <TimeframeTab
          label="30m"
          active={activeTimeframe === "30"}
          signal={signal30m ?? undefined}
          onClick={() => setActiveTimeframe("30")}
        />
      </div>

      {signal1m && (
        <SignalCandleInfo
          signal={signal1m}
          resolution="1"
          label="1m"
          alarm={alarms.find((a) => a.resolution === "1") ?? null}
        />
      )}
      {signal5m && (
        <SignalCandleInfo
          signal={signal5m}
          resolution="5"
          label="5m"
          alarm={alarms.find((a) => a.resolution === "5") ?? null}
        />
      )}
      {signal30m && (
        <SignalCandleInfo
          signal={signal30m}
          resolution="30"
          label="30m"
          alarm={alarms.find((a) => a.resolution === "30") ?? null}
        />
      )}

      {activeSignal ? (
        <div className="">
          
          <ProfitChart data={profitHistory} />
        </div>
      ) : (
        <div className="flex items-center gap-4 rounded-xl bg-surface p-4 shadow-sm">
          <h3 className="shrink-0 text-sm font-semibold text-foreground">
            {activeTimeframe === "1" ? "1m" : activeTimeframe === "5" ? "5m" : "30m"} Signal
          </h3>
          <span className="text-sm text-muted">No active signal</span>
        </div>
      )}

      {/* Live Price WS Debug */}
      <LivePriceDebug activeResolution={activeTimeframe} />

      {/* Debug Log Panel */}
      <details className="rounded-lg border border-border-subtle bg-surface-sunken">
        <summary className="cursor-pointer px-3 py-2 text-[10px] font-medium text-muted select-none">
          Profit Sequence Debug ({debugLog.length} entries)
        </summary>
        <div className="max-h-48 overflow-y-auto px-3 pb-2 space-y-2">
          <button
            onClick={fetchDbDebug}
            className="rounded bg-brand-500/10 px-2 py-1 text-[10px] font-medium text-brand-600 hover:bg-brand-500/20"
          >
            Refresh DB Debug
          </button>

          {dbDebug && (
            <div className="rounded bg-surface p-2 text-[10px] font-mono">
              <p className="font-semibold text-foreground">DB Summary:</p>
              <p>Total records: {dbDebug.totalRecords}</p>
              <p>Active signals: {dbDebug.activeSignals}</p>
              {dbDebug.signals.map((s) => (
                <div key={s.signalId} className="mt-1 border-t border-border-subtle pt-1">
                  <p>Signal #{s.signalId} ({s.resolution}m) — {s.pointCount} pts</p>
                  <p className="text-foreground/60">
                    [{s.sequence.map((v) => v.toFixed(3)).join(", ")}]
                  </p>
                </div>
              ))}
              {dbDebug.latestRawRecords.length > 0 && (
                <div className="mt-1 border-t border-border-subtle pt-1">
                  <p className="font-semibold text-foreground">Latest Raw Records:</p>
                  {dbDebug.latestRawRecords.map((r) => (
                    <p key={r.id} className="text-foreground/60">
                      #{r.id} | sig:{r.signalId} | pnl:{r.pnlPercentage.toFixed(4)}% | price:${r.currentPrice}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {debugLog.length === 0 ? (
            <p className="text-[10px] text-muted">Waiting for data…</p>
          ) : (
            <pre className="whitespace-pre-wrap font-mono text-[10px] leading-5 text-foreground/70">
              {debugLog.map((line, i) => (
                <div key={i} className={i === 0 ? "text-foreground font-semibold" : ""}>
                  {line}
                </div>
              ))}
            </pre>
          )}
        </div>
      </details>
    </div>
  );
}
