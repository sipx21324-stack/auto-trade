"use client";

import { useState, useEffect, useCallback } from "react";
import { fetchQuantSnapshot, type QuantSnapshot } from "@/lib/quant";

type Resolution = "1" | "5" | "30";

interface ForecastItem {
  resolution: Resolution;
  label: string;
  snapshot: QuantSnapshot | null;
  loading: boolean;
  error: string | null;
}

const RESOLUTIONS: { value: Resolution; label: string; minutes: number }[] = [
  { value: "1", label: "1m", minutes: 1 },
  { value: "5", label: "5m", minutes: 5 },
  { value: "30", label: "30m", minutes: 30 },
];

export default function SignalForecast() {
  const [items, setItems] = useState<ForecastItem[]>(
    RESOLUTIONS.map((r) => ({
      resolution: r.value,
      label: r.label,
      snapshot: null,
      loading: true,
      error: null,
    })),
  );
  const [now, setNow] = useState(Date.now());

  const loadAll = useCallback(async () => {
    const results = await Promise.allSettled(
      RESOLUTIONS.map((r) => fetchQuantSnapshot("btc_usdt", r.value)),
    );
    setItems((prev) =>
      prev.map((item, i) => {
        const result = results[i];
        if (result.status === "fulfilled") {
          return { ...item, snapshot: result.value, loading: false, error: null };
        }
        return {
          ...item,
          snapshot: null,
          loading: false,
          error: result.reason instanceof Error ? result.reason.message : "Error",
        };
      }),
    );
  }, []);

  useEffect(() => {
    loadAll();
    const dataInterval = setInterval(loadAll, 30_000);
    return () => clearInterval(dataInterval);
  }, [loadAll]);

  // Tick countdown every second
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="shrink-0 border-b border-border px-3 py-2 space-y-1.5">
      <p className="text-[10px] text-muted uppercase tracking-wider font-medium">
        Signal Forecast
      </p>
      <div className="grid grid-cols-3 gap-1.5">
        {items.map((item) => {
          const rDef = RESOLUTIONS.find((r) => r.value === item.resolution)!;
          return (
            <ForecastCard
              key={item.resolution}
              item={item}
              minutes={rDef.minutes}
              now={now}
            />
          );
        })}
      </div>
    </div>
  );
}

/* ─── Forecast Card ────────────────────────────────────────────────── */

function ForecastCard({
  item,
  minutes,
  now,
}: {
  item: ForecastItem;
  minutes: number;
  now: number;
}) {
  if (item.loading) {
    return (
      <div className="rounded-lg bg-surface-sunken p-2 text-center">
        <p className="text-[9px] text-muted">{item.label}</p>
        <div className="mt-1 flex justify-center">
          <span className="h-3 w-3 animate-spin rounded-full border border-brand-500 border-t-transparent" />
        </div>
      </div>
    );
  }

  if (item.error || !item.snapshot) {
    return (
      <div className="rounded-lg bg-surface-sunken p-2 text-center">
        <p className="text-[9px] text-muted">{item.label}</p>
        <p className="text-[9px] text-red-400 mt-1">--</p>
      </div>
    );
  }

  const prediction = computePrediction(item.snapshot);
  const countdown = computeCountdown(minutes, now);

  const dirColor =
    prediction.direction === "BUY"
      ? "text-green-400"
      : prediction.direction === "SELL"
        ? "text-red-400"
        : "text-muted";

  const dirBg =
    prediction.direction === "BUY"
      ? "bg-green-500/15"
      : prediction.direction === "SELL"
        ? "bg-red-500/15"
        : "bg-muted/10";

  const strengthColor =
    prediction.strength >= 70
      ? "bg-green-500"
      : prediction.strength >= 40
        ? "bg-yellow-500"
        : "bg-red-500";

  return (
    <div className="rounded-lg bg-surface-sunken p-2 space-y-1.5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-medium text-muted">{item.label}</span>
        <span
          className={`text-[8px] font-bold px-1 py-0.5 rounded ${dirBg} ${dirColor}`}
        >
          {prediction.direction ?? "NEUTRAL"}
        </span>
      </div>

      {/* Arrow + Direction */}
      <div className="flex items-center justify-center gap-1">
        {prediction.direction === "BUY" ? (
          <svg className="h-4 w-4 text-green-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        ) : prediction.direction === "SELL" ? (
          <svg className="h-4 w-4 text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 5v14M5 12l7 7 7-7" />
          </svg>
        ) : (
          <svg className="h-4 w-4 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12h14" />
          </svg>
        )}
      </div>

      {/* Countdown */}
      <div className="text-center">
        <p className="text-[10px] font-bold text-foreground tabular-nums">
          {countdown.mins}:{countdown.secs.toString().padStart(2, "0")}
        </p>
        <p className="text-[8px] text-muted">until close</p>
      </div>

      {/* Strength bar */}
      <div>
        <div className="flex items-center justify-between mb-0.5">
          <span className="text-[8px] text-muted">Strength</span>
          <span className="text-[8px] text-foreground font-medium">
            {prediction.strength}
          </span>
        </div>
        <div className="h-1 rounded-full bg-muted/20 overflow-hidden">
          <div
            className={`h-full rounded-full ${strengthColor} transition-all`}
            style={{ width: `${prediction.strength}%` }}
          />
        </div>
      </div>
    </div>
  );
}

/* ─── Prediction Logic ─────────────────────────────────────────────── */

function computePrediction(snapshot: QuantSnapshot): {
  direction: "BUY" | "SELL" | null;
  strength: number;
} {
  const ha = snapshot.heikinAshi;
  const currentIsGreen = ha.currentColor === "green";
  const previousIsGreen = ha.previousColor === "green";

  // If there's already a confirmed color change, the signal has fired
  const colorChanged = currentIsGreen !== previousIsGreen;

  // Build a composite score from multiple indicators
  let bullScore = 0;
  let bearScore = 0;

  // HA direction
  if (ha.currentColor === "green") bullScore += 20;
  else bearScore += 20;

  // HA reversal strength
  if (ha.reversalStrength > 60) {
    if (ha.currentColor === "green") bullScore += 15;
    else bearScore += 15;
  }

  // RSI
  if (snapshot.rsi.current > 55) bullScore += 10;
  else if (snapshot.rsi.current < 45) bearScore += 10;

  if (snapshot.rsi.divergence === "bullish") bullScore += 10;
  else if (snapshot.rsi.divergence === "bearish") bearScore += 10;

  // MACD
  if (snapshot.macd.histogram > 0) bullScore += 8;
  else bearScore += 8;

  if (snapshot.macd.cross === "bullish") bullScore += 12;
  else if (snapshot.macd.cross === "bearish") bearScore += 12;

  // EMA alignment
  if (snapshot.ema.ema20 > snapshot.ema.ema50) bullScore += 5;
  else bearScore += 5;

  // Higher TF trend alignment
  if (snapshot.higherTimeframeTrend.h1 === "bullish") bullScore += 8;
  else if (snapshot.higherTimeframeTrend.h1 === "bearish") bearScore += 8;

  if (snapshot.higherTimeframeTrend.m15 === "bullish") bullScore += 5;
  else if (snapshot.higherTimeframeTrend.m15 === "bearish") bearScore += 5;

  // Volume delta
  if (snapshot.volume.delta > 0) bullScore += 5;
  else bearScore += 5;

  // Market structure
  if (snapshot.marketStructure.breakOfStructure === "bullish") bullScore += 10;
  else if (snapshot.marketStructure.breakOfStructure === "bearish") bearScore += 10;

  if (snapshot.marketStructure.choch === "bullish") bullScore += 8;
  else if (snapshot.marketStructure.choch === "bearish") bearScore += 8;

  // Ichimoku
  if (snapshot.ichimokuM5.priceAboveCloud) bullScore += 5;
  else bearScore += 5;

  const total = bullScore + bearScore;
  if (total === 0) return { direction: null, strength: 50 };

  const maxScore = Math.max(bullScore, bearScore);
  const strength = Math.round((maxScore / total) * 100);

  // If color just changed, signal already fired — show the confirmed direction
  if (colorChanged) {
    return {
      direction: currentIsGreen ? "BUY" : "SELL",
      strength: Math.min(99, strength + 10),
    };
  }

  // Predict the likely next signal direction based on indicator convergence
  const direction = bullScore > bearScore ? "BUY" : "SELL";

  // Lower confidence when indicators are mixed
  const adjustedStrength = strength < 55 ? 50 : strength;

  return { direction, strength: adjustedStrength };
}

/* ─── Countdown ────────────────────────────────────────────────────── */

function computeCountdown(
  resolutionMinutes: number,
  nowMs: number,
): { mins: number; secs: number } {
  const now = new Date(nowMs);
  const totalSecondsInCandle = resolutionMinutes * 60;

  // Seconds elapsed since the start of the current candle
  let elapsedSec: number;
  if (resolutionMinutes === 1) {
    elapsedSec = now.getSeconds();
  } else if (resolutionMinutes === 5) {
    elapsedSec = (now.getMinutes() % 5) * 60 + now.getSeconds();
  } else {
    elapsedSec = (now.getMinutes() % 30) * 60 + now.getSeconds();
  }

  const remainingSec = Math.max(0, totalSecondsInCandle - elapsedSec);
  return {
    mins: Math.floor(remainingSec / 60),
    secs: remainingSec % 60,
  };
}
