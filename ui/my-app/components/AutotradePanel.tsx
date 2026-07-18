"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  fetchActiveSignalByResolution,
  fetchSignalProfitHistory,
  fetchProfitHistoryDebug,
  type ProfitHistoryDebug,
  type AutotradeSignal,
  type SignalResolution,
} from "@/lib/signals";
import { LoadingState, ErrorState } from "@/components/ui";
import TimeframeTab from "@/components/signals/TimeframeTab";
import ProfitChart from "@/components/signals/ProfitChart";
import { useTimeframe } from "@/lib/timeframe-store";
import { useSignalEvents } from "@/lib/useSignalEvents";

export type { AutotradeSignal };

export default function AutotradePanel({
  onSignalsLoaded,
}: {
  onSignalsLoaded?: (signals: AutotradeSignal[], timeframe: SignalResolution) => void;
}) {
  const [activeTimeframe, setActiveTimeframe] = useTimeframe();
  const [signal5m, setSignal5m] = useState<AutotradeSignal | null>(null);
  const [signal30m, setSignal30m] = useState<AutotradeSignal | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profitHistory5m, setProfitHistory5m] = useState<number[]>([0]);
  const [profitHistory30m, setProfitHistory30m] = useState<number[]>([0]);
  const [debugLog, setDebugLog] = useState<string[]>([]);
  const [dbDebug, setDbDebug] = useState<ProfitHistoryDebug | null>(null);
  const lastSignalId5mRef = useRef<number | null>(null);
  const lastSignalId30mRef = useRef<number | null>(null);
  const { confirmedSignals } = useSignalEvents();

  const activeSignal = activeTimeframe === "5" ? signal5m : signal30m;
  const profitHistory = activeTimeframe === "5" ? profitHistory5m : profitHistory30m;

  const addDebugLog = useCallback((msg: string) => {
    const ts = new Date().toLocaleTimeString("en-US", { hour12: false });
    setDebugLog((prev) => [`[${ts}] ${msg}`, ...prev].slice(0, 50));
  }, []);

  const fetchSignals = useCallback(async () => {
    try {
      const [res5m, res30m] = await Promise.all([
        fetchActiveSignalByResolution("5"),
        fetchActiveSignalByResolution("30"),
      ]);

      setSignal5m(res5m);
      setSignal30m(res30m);

      const currentSignal = activeTimeframe === "5" ? res5m : res30m;
      onSignalsLoaded?.(currentSignal ? [currentSignal] : [], activeTimeframe);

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
    const currentSignal = activeTimeframe === "5" ? signal5m : signal30m;
    onSignalsLoaded?.(currentSignal ? [currentSignal] : [], activeTimeframe);
  }, [activeTimeframe, signal5m, signal30m, onSignalsLoaded]);

  if (loading) return <LoadingState label="Loading signals…" />;
  if (error) return <ErrorState message={error} />;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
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

      {activeSignal ? (
        <div className="">
          <ProfitChart data={profitHistory} />
        </div>
      ) : (
        <div className="flex items-center gap-4 rounded-xl bg-surface p-4 shadow-sm">
          <h3 className="shrink-0 text-sm font-semibold text-foreground">
            {activeTimeframe === "5" ? "5m" : "30m"} Signal
          </h3>
          <span className="text-sm text-muted">No active signal</span>
        </div>
      )}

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
