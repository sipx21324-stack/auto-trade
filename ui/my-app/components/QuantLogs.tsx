"use client";

import { useState, useEffect, useCallback } from "react";
import {
  fetchQuantSnapshot,
  type QuantSnapshot,
} from "@/lib/quant";

type Tab = "departure" | "indicators" | "snapshot";
type Resolution = "1" | "5" | "30";

const RESOLUTIONS: { value: Resolution; label: string }[] = [
  { value: "1", label: "1m" },
  { value: "5", label: "A" },
  { value: "30", label: "B" },
];

export default function QuantLogs() {
  const [snapshot, setSnapshot] = useState<QuantSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("departure");
  const [resolution, setResolution] = useState<Resolution>("5");
  const [autoRefresh, setAutoRefresh] = useState(true);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchQuantSnapshot("btc_usdt", resolution);
      setSnapshot(data);
      setLastUpdate(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در دریافت داده");
    } finally {
      setLoading(false);
    }
  }, [resolution]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(loadData, 30_000);
    return () => clearInterval(interval);
  }, [autoRefresh, loadData]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Timeframe Selector */}
      <div className="flex border-b border-border text-xs shrink-0">
        {RESOLUTIONS.map((r) => (
          <button
            key={r.value}
            onClick={() => setResolution(r.value)}
            className={`flex-1 px-2 py-1.5 font-medium transition-colors ${
              resolution === r.value
                ? "bg-brand-500/10 text-brand-500"
                : "text-muted hover:text-foreground"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-border text-xs shrink-0">
        {(["departure", "indicators", "snapshot"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`flex-1 px-2 py-2 font-medium transition-colors ${
              activeTab === tab
                ? "border-b-2 border-brand-500 text-brand-500"
                : "text-muted hover:text-foreground"
            }`}
          >
            {tab === "departure" ? "Departure" : tab === "indicators" ? "Indicators" : "Snapshot"}
          </button>
        ))}
      </div>

      {/* Status bar */}
      <div className="flex items-center justify-between px-3 py-1.5 text-[10px] text-muted border-b border-border/50 shrink-0">
        <span>
          {lastUpdate ? `${lastUpdate.toLocaleTimeString("en-GB")}` : ""}
        </span>
        <button
          onClick={() => setAutoRefresh(!autoRefresh)}
          className={`px-1.5 py-0.5 rounded text-[9px] font-medium transition-colors ${
            autoRefresh
              ? "bg-green-500/10 text-green-600"
              : "bg-muted/20 text-muted"
          }`}
        >
          {autoRefresh ? "AUTO 30s" : "MANUAL"}
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-3 py-2 min-h-0">
        {loading && !snapshot && (
          <div className="flex items-center justify-center py-8 text-xs text-muted">
            <LoadingSpinner />
            <span className="mr-2">Loading...</span>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-500">
            {error}
          </div>
        )}

        {snapshot && activeTab === "departure" && <DepartureView data={snapshot} />}
        {snapshot && activeTab === "indicators" && <IndicatorsView data={snapshot} />}
        {snapshot && activeTab === "snapshot" && <SnapshotView data={snapshot} />}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   DEPARTURE TAB
   ═══════════════════════════════════════════════════════════════════════ */

function DepartureView({ data }: { data: QuantSnapshot }) {
  const d = computeDeparture(data);

  return (
    <div className="space-y-3">
      {/* Main Score */}
      <div className="rounded-lg bg-surface-sunken p-3 text-center">
        <p className="text-[10px] text-muted uppercase tracking-wider">Departure Score</p>
        <p className="text-3xl font-bold text-foreground mt-1">
          {d.departureScore}<span className="text-sm font-normal text-muted">/100</span>
        </p>
        <ScoreBar value={d.departureScore} />
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-2 gap-2">
        <StatBox label="Trend Strength" value={d.trendStrength} />
        <StatBox label="Confidence" value={d.confidence} />
        <StatBox label="Continuation" value={d.continuationProbability} suffix="%" />
        <StatBox label="Fake Signal" value={d.fakeSignalProbability} suffix="%" danger />
      </div>

      {/* TP */}
      <div className="rounded-lg bg-surface-sunken p-3">
        <p className="text-[10px] text-muted uppercase tracking-wider mb-2">Take Profit Probability</p>
        <div className="flex gap-2">
          <TPBadge label="TP1" value={d.tp1} color="green" />
          <TPBadge label="TP2" value={d.tp2} color="yellow" />
          <TPBadge label="TP3" value={d.tp3} color="red" />
        </div>
      </div>

      {/* Breakdown */}
      <div className="rounded-lg bg-surface-sunken p-3">
        <p className="text-[10px] text-muted uppercase tracking-wider mb-2">Departure Breakdown</p>
        <div className="space-y-1.5">
          <BreakdownRow label="Momentum" value={d.b.momentum} />
          <BreakdownRow label="Impulse" value={d.b.impulse} />
          <BreakdownRow label="Trend Align" value={d.b.trendAlignment} />
          <BreakdownRow label="Liquidity" value={d.b.liquidity} />
          <BreakdownRow label="Volatility" value={d.b.volatility} />
          <BreakdownRow label="Continuation" value={d.b.continuation} />
          <BreakdownRow label="Reversal" value={d.b.reversal} />
          <BreakdownRow label="Risk" value={d.b.risk} danger />
        </div>
      </div>

      {/* trend */}
      <div className="rounded-lg bg-surface-sunken p-3">
        <p className="text-[10px] text-muted uppercase tracking-wider mb-2">Trend filter</p>
        <div className="flex items-center gap-2">
          <span className={`h-3 w-3 rounded-full ${data.heikinAshi.currentColor === "green" ? "bg-green-500" : "bg-red-500"}`} />
          <span className="text-xs text-foreground">
            {data.heikinAshi.previousColor} → {data.heikinAshi.currentColor}
          </span>
          <span className="mr-auto text-[10px] text-muted">Rev: {data.heikinAshi.reversalStrength}</span>
        </div>
        <div className="mt-2 flex gap-3 text-[10px] text-muted">
          <span>Body: {data.heikinAshi.bodySize.toFixed(2)}</span>
          <span>UW: {data.heikinAshi.upperShadow.toFixed(2)}</span>
          <span>LW: {data.heikinAshi.lowerShadow.toFixed(2)}</span>
          {data.heikinAshi.isShadowless && <span className="text-brand-500 font-medium">Shadowless</span>}
        </div>
      </div>

      <div className="rounded-lg bg-surface-sunken p-3">
        <p className="text-[10px] text-muted uppercase tracking-wider mb-1">Expected Move</p>
        <p className="text-sm font-semibold text-foreground">{d.expectedMove}</p>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   INDICATORS TAB
   ═══════════════════════════════════════════════════════════════════════ */

function IndicatorsView({ data }: { data: QuantSnapshot }) {
  return (
    <div className="space-y-3">
      <IC title="RSI">
        <div className="flex items-center justify-between">
          <span className="text-lg font-bold text-foreground">{data.rsi.current}</span>
          <RSIBadge value={data.rsi.current} />
        </div>
        <div className="mt-1 flex gap-3 text-[10px] text-muted">
          <span>Slope: {data.rsi.slope > 0 ? "+" : ""}{data.rsi.slope}</span>
          <span>Prev: {data.rsi.previous}</span>
          {data.rsi.divergence !== "none" && (
            <span className={`font-medium ${data.rsi.divergence === "bullish" ? "text-green-500" : "text-red-500"}`}>
              {data.rsi.divergence} div
            </span>
          )}
        </div>
        <div className="mt-2 relative h-1.5 rounded-full bg-muted/20 overflow-hidden">
          <div className="absolute right-0 top-0 h-full w-[30%] bg-red-500/10" />
          <div className="absolute left-0 top-0 h-full w-[30%] bg-green-500/10" />
          <div className="absolute top-0 h-full w-0.5 bg-foreground rounded-full" style={{ right: `${data.rsi.current}%` }} />
        </div>
      </IC>

      <IC title="MACD">
        <div className="flex items-center gap-3 text-xs">
          <span className="text-foreground">{data.macd.macd}</span>
          <span className="text-muted">Sig: {data.macd.signal}</span>
          <span className={`font-medium ${data.macd.histogram >= 0 ? "text-green-500" : "text-red-500"}`}>
            H: {data.macd.histogram > 0 ? "+" : ""}{data.macd.histogram}
          </span>
        </div>
        {data.macd.cross !== "none" && (
          <span className={`inline-block mt-1 text-[10px] font-medium px-1.5 py-0.5 rounded ${
            data.macd.cross === "bullish" ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500"
          }`}>
            {data.macd.cross.toUpperCase()} Cross
          </span>
        )}
      </IC>

      <IC title="ATR">
        <div className="flex gap-4 text-xs">
          <div><span className="text-muted">14: </span><span className="text-foreground font-medium">{data.atr.atr14}</span></div>
          <div><span className="text-muted">50: </span><span className="text-foreground font-medium">{data.atr.atr50}</span></div>
        </div>
        {data.atr.atr50 > 0 && (
          <div className="mt-1 text-[10px] text-muted">
            Ratio: {(data.atr.atr14 / data.atr.atr50).toFixed(2)}
            {data.atr.atr14 > data.atr.atr50 * 1.2 && <span className="text-yellow-500 ml-1">Expanding</span>}
          </div>
        )}
      </IC>

      <IC title="EMA">
        <div className="flex gap-4 text-[10px]">
          <div className="text-center"><p className="text-muted">20</p><p className="text-foreground font-medium">{data.ema.ema20}</p></div>
          <div className="text-center"><p className="text-muted">50</p><p className="text-foreground font-medium">{data.ema.ema50}</p></div>
          <div className="text-center"><p className="text-muted">200</p><p className="text-foreground font-medium">{data.ema.ema200}</p></div>
          <div className="mr-auto flex items-center">
            {data.ema.ema20 > data.ema.ema50 && data.ema.ema50 > data.ema.ema200
              ? <span className="text-[10px] text-green-500 font-medium">Bullish</span>
              : data.ema.ema20 < data.ema.ema50 && data.ema.ema50 < data.ema.ema200
                ? <span className="text-[10px] text-red-500 font-medium">Bearish</span>
                : <span className="text-[10px] text-muted">Mixed</span>}
          </div>
        </div>
      </IC>

      <IC title="Volume">
        <div className="flex items-center gap-3 text-xs">
          <span className="text-foreground">{data.volume.current.toLocaleString()}</span>
          <span className="text-muted">Avg: {data.volume.average20.toLocaleString()}</span>
          {data.volume.spike && <span className="bg-yellow-500/10 text-yellow-500 text-[10px] px-1.5 py-0.5 rounded font-medium">SPIKE</span>}
        </div>
        <div className="mt-1 text-[10px] text-muted">
          Delta: {data.volume.delta > 0 ? "+" : ""}{data.volume.delta.toLocaleString()}
          {data.volume.delta > 0 ? <span className="text-green-500 ml-1">Buy</span> : data.volume.delta < 0 ? <span className="text-red-500 ml-1">Sell</span> : null}
        </div>
      </IC>

      <IC title="Ichimoku M5">
        <div className="flex gap-3 text-[10px]">
          <span className="text-muted">TK: {data.ichimokuM5.tenkan}</span>
          <span className="text-muted">KJ: {data.ichimokuM5.kijun}</span>
        </div>
        <div className="flex gap-3 text-[10px] mt-1">
          <span className={`font-medium ${data.ichimokuM5.cloudColor === "green" ? "text-green-500" : "text-red-500"}`}>
            Cloud: {data.ichimokuM5.cloudColor}
          </span>
          <span className={data.ichimokuM5.priceAboveCloud ? "text-green-500" : "text-red-500"}>
            {data.ichimokuM5.priceAboveCloud ? "Above" : "Below"}
          </span>
          <span className="text-muted">Dist: {data.ichimokuM5.distanceToCloud}</span>
        </div>
      </IC>

      <IC title="Ichimoku M15">
        <div className="flex gap-3 text-[10px]">
          <span className="text-muted">TK: {data.ichimokuM15.tenkan}</span>
          <span className="text-muted">KJ: {data.ichimokuM15.kijun}</span>
        </div>
        <div className="flex gap-3 text-[10px] mt-1">
          <span className={`font-medium ${data.ichimokuM15.cloudColor === "green" ? "text-green-500" : "text-red-500"}`}>
            Cloud: {data.ichimokuM15.cloudColor}
          </span>
          <span className={data.ichimokuM15.priceAboveCloud ? "text-green-500" : "text-red-500"}>
            {data.ichimokuM15.priceAboveCloud ? "Above" : "Below"}
          </span>
        </div>
      </IC>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   SNAPSHOT TAB
   ═══════════════════════════════════════════════════════════════════════ */

function SnapshotView({ data }: { data: QuantSnapshot }) {
  return (
    <div className="space-y-3">
      <div className="rounded-lg bg-surface-sunken p-3">
        <p className="text-[10px] text-muted uppercase tracking-wider mb-1">Session</p>
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${data.tradingSession.currentSession !== "off_hours" ? "bg-green-500" : "bg-yellow-500"}`} />
          <span className="text-xs text-foreground capitalize">{data.tradingSession.currentSession}</span>
          <span className="text-[10px] text-muted mr-auto">{data.tradingSession.hour}:{String(data.tradingSession.minute).padStart(2, "0")} UTC</span>
        </div>
      </div>

      <div className="rounded-lg bg-surface-sunken p-3">
        <p className="text-[10px] text-muted uppercase tracking-wider mb-1">BTC</p>
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-foreground">${data.btcStatus.price.toLocaleString()}</span>
          <span className={`text-[10px] font-medium ${data.btcStatus.change24h >= 0 ? "text-green-500" : "text-red-500"}`}>
            {data.btcStatus.change24h >= 0 ? "+" : ""}{data.btcStatus.change24h}%
          </span>
        </div>
      </div>

      <div className="rounded-lg bg-surface-sunken p-3">
        <p className="text-[10px] text-muted uppercase tracking-wider mb-2">Higher TF Trend</p>
        <div className="flex gap-2">
          <TrendBadge label="M15" trend={data.higherTimeframeTrend.m15} />
          <TrendBadge label="H1" trend={data.higherTimeframeTrend.h1} />
          <TrendBadge label="H4" trend={data.higherTimeframeTrend.h4} />
        </div>
      </div>

      <div className="rounded-lg bg-surface-sunken p-3">
        <p className="text-[10px] text-muted uppercase tracking-wider mb-2">Market Structure</p>
        <div className="grid grid-cols-2 gap-1 text-[10px]">
          {(["higherHigh", "higherLow", "lowerHigh", "lowerLow"] as const).map((k) => (
            <div key={k} className="flex items-center gap-1">
              <span className={`h-1.5 w-1.5 rounded-full ${
                data.marketStructure[k] ? (k.startsWith("higher") ? "bg-green-500" : "bg-red-500") : "bg-muted/30"
              }`} />
              <span className="text-muted">{k.replace(/([A-Z])/g, " $1").trim()}</span>
            </div>
          ))}
        </div>
        {data.marketStructure.breakOfStructure !== "none" && (
          <div className="mt-2 text-[10px] font-medium" style={{ color: data.marketStructure.breakOfStructure === "bullish" ? "#22c55e" : "#ef4444" }}>
            BOS: {data.marketStructure.breakOfStructure}
          </div>
        )}
        {data.marketStructure.choch !== "none" && (
          <div className="mt-1 text-[10px] text-yellow-500 font-medium">CHOCH: {data.marketStructure.choch}</div>
        )}
        {data.marketStructure.liquiditySweep && (
          <div className="mt-1 text-[10px] text-purple-500 font-medium">Liquidity Sweep</div>
        )}
      </div>

      <div className="rounded-lg bg-surface-sunken p-3">
        <p className="text-[10px] text-muted uppercase tracking-wider mb-2">S/R</p>
        <div className="text-xs space-y-1">
          <div><span className="text-muted">R: </span><span className="text-red-500">${data.supportResistance.nearestResistance.toLocaleString()}</span><span className="text-[10px] text-muted ml-1">{data.supportResistance.resistanceDistance}%</span></div>
          <div><span className="text-muted">S: </span><span className="text-green-500">${data.supportResistance.nearestSupport.toLocaleString()}</span><span className="text-[10px] text-muted ml-1">{data.supportResistance.supportDistance}%</span></div>
        </div>
      </div>

      {data.realCandles.length > 0 && (
        <div className="rounded-lg bg-surface-sunken p-3">
          <p className="text-[10px] text-muted uppercase tracking-wider mb-2">Last Candle</p>
          <div className="grid grid-cols-2 gap-1 text-[10px]">
            <div><span className="text-muted">O: </span><span className="text-foreground">{data.realCandles[data.realCandles.length - 1].open}</span></div>
            <div><span className="text-muted">H: </span><span className="text-foreground">{data.realCandles[data.realCandles.length - 1].high}</span></div>
            <div><span className="text-muted">L: </span><span className="text-foreground">{data.realCandles[data.realCandles.length - 1].low}</span></div>
            <div><span className="text-muted">C: </span><span className="text-foreground">{data.realCandles[data.realCandles.length - 1].close}</span></div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   SHARED UI
   ═══════════════════════════════════════════════════════════════════════ */

function ScoreBar({ value }: { value: number }) {
  const c = value >= 70 ? "bg-green-500" : value >= 40 ? "bg-yellow-500" : "bg-red-500";
  return (
    <div className="mt-2 h-1.5 rounded-full bg-muted/20 overflow-hidden">
      <div className={`h-full rounded-full ${c} transition-all`} style={{ width: `${value}%` }} />
    </div>
  );
}

function StatBox({ label, value, suffix, danger }: { label: string; value: number; suffix?: string; danger?: boolean }) {
  return (
    <div className="rounded-lg bg-surface-sunken p-2 text-center">
      <p className="text-[9px] text-muted uppercase">{label}</p>
      <p className={`text-sm font-bold ${danger && value > 50 ? "text-red-500" : "text-foreground"}`}>{value}{suffix ?? ""}</p>
    </div>
  );
}

function TPBadge({ label, value, color }: { label: string; value: number; color: string }) {
  const cls: Record<string, string> = { green: "bg-green-500/10 text-green-500", yellow: "bg-yellow-500/10 text-yellow-500", red: "bg-red-500/10 text-red-500" };
  return (
    <div className={`flex-1 rounded-lg px-2 py-1.5 text-center ${cls[color]}`}>
      <p className="text-[9px] font-medium">{label}</p>
      <p className="text-sm font-bold">{value}%</p>
    </div>
  );
}

function BreakdownRow({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  const c = value >= 70 ? "bg-green-500" : value >= 40 ? "bg-yellow-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <span className="text-[10px] text-muted w-24 shrink-0">{label}</span>
      <div className="flex-1 h-1 rounded-full bg-muted/20 overflow-hidden">
        <div className={`h-full rounded-full ${c}`} style={{ width: `${value}%` }} />
      </div>
      <span className={`text-[10px] font-medium ${danger && value > 50 ? "text-red-500" : "text-foreground"} w-7 text-right`}>{value}</span>
    </div>
  );
}

function IC({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-surface-sunken p-3">
      <p className="text-[10px] text-muted uppercase tracking-wider mb-1.5">{title}</p>
      {children}
    </div>
  );
}

function RSIBadge({ value }: { value: number }) {
  let label = "Neutral"; let cls = "bg-muted/20 text-muted";
  if (value >= 70) { label = "OB"; cls = "bg-red-500/10 text-red-500"; }
  else if (value >= 60) { label = "Strong"; cls = "bg-green-500/10 text-green-500"; }
  else if (value <= 30) { label = "OS"; cls = "bg-green-500/10 text-green-500"; }
  else if (value <= 40) { label = "Weak"; cls = "bg-red-500/10 text-red-500"; }
  return <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${cls}`}>{label}</span>;
}

function TrendBadge({ label, trend }: { label: string; trend: "bullish" | "bearish" | "neutral" }) {
  const c: Record<string, string> = {
    bullish: "bg-green-500/10 text-green-500 border-green-500/20",
    bearish: "bg-red-500/10 text-red-500 border-red-500/20",
    neutral: "bg-muted/10 text-muted border-muted/20",
  };
  return (
    <div className={`flex-1 rounded border px-2 py-1 text-center text-[10px] font-medium ${c[trend]}`}>
      <p className="text-[8px] text-muted mb-0.5">{label}</p>
      <p className="capitalize">{trend}</p>
    </div>
  );
}

function LoadingSpinner() {
  return (
    <svg className="animate-spin h-3.5 w-3.5 text-brand-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   LOCAL DEPARTURE COMPUTATION
   ═══════════════════════════════════════════════════════════════════════ */

function computeDeparture(s: QuantSnapshot) {
  const b = {
    momentum: scoreM(s), impulse: scoreI(s), trendAlignment: scoreT(s),
    liquidity: scoreL(s), volatility: scoreV(s), continuation: scoreC(s),
    reversal: scoreR(s), risk: scoreK(s),
  };
  const w = { momentum: 0.15, impulse: 0.10, trendAlignment: 0.20, liquidity: 0.10, volatility: 0.10, continuation: 0.15, reversal: 0.10, risk: 0.10 };
  const ds = cl(Object.entries(b).reduce((s, [k, v]) => s + v * w[k as keyof typeof w], 0));
  const ts = cl(b.trendAlignment * 0.4 + b.momentum * 0.3 + b.continuation * 0.3);
  const cp = cl(b.continuation * 0.5 + b.trendAlignment * 0.3 + (100 - b.reversal) * 0.2);
  const fs = cl(b.reversal * 0.4 + b.risk * 0.3 + (100 - b.momentum) * 0.3);
  const conf = cl(b.trendAlignment * 0.3 + b.momentum * 0.2 + b.continuation * 0.2 + (100 - b.risk) * 0.15 + (100 - b.reversal) * 0.15);
  return { departureScore: ds, trendStrength: ts, continuationProbability: cp, fakeSignalProbability: fs, confidence: conf, expectedMove: `${((b.momentum / 100) * 3 + 0.5).toFixed(1)} ATR`, tp1: cl(Math.max(20, Math.min(99, conf * 1.05))), tp2: cl(Math.max(10, Math.min(90, conf * 0.85))), tp3: cl(Math.max(5, Math.min(80, conf * 0.6))), b };
}

function scoreM(s: QuantSnapshot): number {
  let v = 50;
  if (s.rsi.current > 60) v += 15; else if (s.rsi.current < 40) v -= 15;
  if (Math.abs(s.rsi.slope) > 3) v += s.rsi.slope > 0 ? 10 : -10;
  if (s.macd.histogram > 0) v += 10; else v -= 10;
  if (s.macd.cross === "bullish") v += 15; else if (s.macd.cross === "bearish") v -= 15;
  return cl(v);
}
function scoreI(s: QuantSnapshot): number {
  let v = 50;
  if (s.heikinAshi.isShadowless) v += 25;
  else if (s.heikinAshi.bodySize > s.heikinAshi.upperShadow + s.heikinAshi.lowerShadow) v += 15;
  v += (s.heikinAshi.reversalStrength - 50) * 0.5;
  if (s.volume.spike) v += 15;
  if (s.heikinAshi.currentColor === "green" && s.volume.delta > 0) v += 10;
  if (s.heikinAshi.currentColor === "red" && s.volume.delta < 0) v += 10;
  return cl(v);
}
function scoreT(s: QuantSnapshot): number {
  let v = 50; const d = s.heikinAshi.currentColor === "green" ? "bullish" : "bearish";
  if (s.higherTimeframeTrend.m15 === d) v += 12;
  if (s.higherTimeframeTrend.h1 === d) v += 12;
  if (s.higherTimeframeTrend.h4 === d) v += 16;
  if (s.ema.ema20 > s.ema.ema50 && d === "bullish") v += 10;
  if (s.ema.ema20 < s.ema.ema50 && d === "bearish") v += 10;
  if (s.ichimokuM5.priceAboveCloud && d === "bullish") v += 10;
  if (!s.ichimokuM5.priceAboveCloud && d === "bearish") v += 10;
  return cl(v);
}
function scoreL(s: QuantSnapshot): number {
  let v = 50;
  if (s.volume.average20 > 0) v += Math.min(20, (s.volume.current / s.volume.average20 - 1) * 20);
  if (s.marketStructure.liquiditySweep) v += 20;
  if (s.supportResistance.resistanceDistance < 0.5 || s.supportResistance.supportDistance < 0.5) v += 10;
  return cl(v);
}
function scoreV(s: QuantSnapshot): number {
  let v = 50;
  if (s.atr.atr50 > 0) { const r = s.atr.atr14 / s.atr.atr50; if (r > 1.2) v += 20; else if (r < 0.8) v -= 15; }
  if (s.volume.spike) v += 15;
  return cl(v);
}
function scoreC(s: QuantSnapshot): number {
  let v = 50;
  if (s.marketStructure.higherHigh && s.marketStructure.higherLow) v += 25;
  if (s.marketStructure.lowerHigh && s.marketStructure.lowerLow) v -= 25;
  const d = s.heikinAshi.currentColor;
  if (s.marketStructure.breakOfStructure === "bullish" && d === "green") v += 20;
  if (s.marketStructure.breakOfStructure === "bearish" && d === "red") v += 20;
  if (s.higherTimeframeTrend.h1 === "bullish" && d === "green") v += 10;
  if (s.higherTimeframeTrend.h1 === "bearish" && d === "red") v += 10;
  return cl(v);
}
function scoreR(s: QuantSnapshot): number {
  let v = 30;
  if (s.marketStructure.choch !== "none") v += 30;
  if (s.rsi.divergence !== "none") v += 20;
  const d = s.heikinAshi.currentColor === "green" ? "bullish" : "bearish";
  if (s.macd.cross !== "none" && s.macd.cross !== d) v += 15;
  return cl(v);
}
function scoreK(s: QuantSnapshot): number {
  let v = 30;
  if (s.atr.atr50 > 0 && s.atr.atr14 / s.atr.atr50 > 1.5) v += 25;
  if (s.volume.average20 > 0 && s.volume.current < s.volume.average20 * 0.5) v += 20;
  const d = s.heikinAshi.currentColor === "green" ? "bullish" : "bearish";
  if (s.higherTimeframeTrend.h4 !== "neutral" && s.higherTimeframeTrend.h4 !== d) v += 15;
  if (s.supportResistance.resistanceDistance < 0.3 && d === "bullish") v += 10;
  if (s.supportResistance.supportDistance < 0.3 && d === "bearish") v += 10;
  return cl(v);
}
function cl(v: number, min = 0, max = 100): number { return Math.round(Math.max(min, Math.min(max, v))); }
