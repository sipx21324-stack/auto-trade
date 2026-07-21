"use client";

import { api } from "./api-client";

export type SignalType = "BUY" | "SELL";
export type SignalResolution = "1" | "5" | "30";

export type AutotradeSignal = {
  id: number;
  symbol: string;
  signalType: SignalType;
  timestamp: string;
  candleData: {
    open: number;
    high: number;
    low: number;
    close: number;
  } | null;
  status: string; // 'ACTIVE' | 'EXITED' | 'STOPPED'
  message: string;
  resolution: SignalResolution;
  entryPrice: number | null;
  exitPrice: number | null;
  exitedAt: string | null;
  stopLoss: number | null;
  takeProfit: number | null;
  riskRewardRatio: number | null;
  pnlPercentage: number | null;
};

export async function fetchActiveSignals(): Promise<AutotradeSignal[]> {
  const res = await api.get<AutotradeSignal[]>("/autotrade-signals/active");
  return res.data;
}

export type ActiveAlarm = {
  resolution: string;
  signalType: string;
  price: number;
  timestamp: string;
  candleTime: string;
};

/** Forming HA color-change alarms (same payload as WS `signal-alarm`). */
export async function fetchActiveAlarms(): Promise<ActiveAlarm[]> {
  const res = await api.get<ActiveAlarm[]>("/autotrade-signals/alarms");
  return res.data ?? [];
}

export async function fetchActiveSignalByResolution(
  resolution: SignalResolution,
): Promise<AutotradeSignal | null> {
  try {
    const res = await api.get<AutotradeSignal | null>(
      `/autotrade-signals/active/${resolution}`,
    );
    return res.data;
  } catch {
    return null;
  }
}

export async function fetchSignalsByResolution(
  resolution: SignalResolution,
): Promise<AutotradeSignal[]> {
  const res = await api.get<AutotradeSignal[]>("/autotrade-signals", {
    params: { resolution },
  });
  return res.data;
}

export async function fetchCurrentPrice(): Promise<number | null> {
  const res = await api.get<{ price: number }>("/autotrade-signals/current-price");
  return res.data.price ?? null;
}

export async function fetchSignalProfitHistory(
  signalId: number,
): Promise<number[]> {
  const res = await api.get<{ pnlPercentage: number }[]>(
    `/autotrade-signals/${signalId}/profit-history`,
  );
  // Response is now consistent: always {pnlPercentage, currentPrice, recordedAt, entryPrice, ...}
  return res.data.map((r) => Number(r.pnlPercentage));
}

/** Computes live P&L% for a signal against the current market price. */
export function computeSignalPnlPercentage(
  signal: Pick<AutotradeSignal, "signalType" | "entryPrice">,
  currentPrice: number | null,
): number | null {
  const entry = signal.entryPrice;
  if (!entry || !currentPrice) return null;
  return signal.signalType === "BUY"
    ? ((currentPrice - entry) / entry) * 100
    : ((entry - currentPrice) / entry) * 100;
}

export type ProfitHistoryDebug = {
  totalRecords: number;
  activeSignals: number;
  signals: {
    signalId: number;
    resolution: string;
    pointCount: number;
    sequence: number[];
    firstRecordedAt: string;
    lastRecordedAt: string;
  }[];
  latestRawRecords: {
    id: number;
    signalId: number;
    pnlPercentage: number;
    currentPrice: number;
    recordedAt: string;
  }[];
};

export async function fetchProfitHistoryDebug(): Promise<ProfitHistoryDebug> {
  const res = await api.get<ProfitHistoryDebug>("/autotrade-signals/profit-history/debug");
  return res.data;
}
