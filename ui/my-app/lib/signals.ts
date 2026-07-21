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
  /** Realized (or live) P&L in risk units when available from API. */
  pnlR?: number | null;
  /** Peak unrealized profit in R while open (max favorable excursion). */
  maxFavorableR?: number | null;
  /** SL | FLIP — why the signal closed. (Legacy TP may still appear.) */
  exitReason?: "SL" | "TP" | "FLIP" | string | null;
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

/** Recent signals across product TFs (5m + 30m). */
export async function fetchAutotradeSignals(params?: {
  resolution?: string;
  status?: string;
  signalType?: string;
}): Promise<AutotradeSignal[]> {
  const res = await api.get<AutotradeSignal[]>("/autotrade-signals", {
    params: params ?? {},
  });
  return Array.isArray(res.data) ? res.data : [];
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

export type ProfitHistoryBulkItem = {
  signalId: number;
  signalType: string;
  resolution: string;
  status: string;
  entryPrice: number | null;
  exitPrice: number | null;
  pnlPercentage: number | null;
  sequenceLength: number;
  sequencePnlValues: number[];
};

export async function fetchProfitHistoryBulk(
  resolution?: string,
  from?: string,
): Promise<ProfitHistoryBulkItem[]> {
  const res = await api.get<ProfitHistoryBulkItem[]>(
    "/autotrade-signals/profit-history/bulk",
    {
      params: {
        ...(resolution ? { resolution } : {}),
        ...(from ? { from } : {}),
      },
    },
  );
  return Array.isArray(res.data) ? res.data : [];
}

export type SignalAnalytics = {
  strategy: {
    /** @deprecated No hard TP — exits are SL | FLIP */
    rrMultiple?: number;
    exits?: Array<"SL" | "FLIP" | string>;
    productResolutions: string[];
    htfBias?: Record<string, string>;
    /** JS weekday numbers closed for trading (0=Sun, 6=Sat). */
    noTradeWeekdays?: number[];
    timezone?: string;
  };
  resolution: string | null;
  counts: {
    total: number;
    active: number;
    exited: number;
    wins: number;
    losses: number;
  };
  metrics: {
    sumR: number;
    winRate: number | null;
    expectancyR: number | null;
  };
  exitBreakdown: { SL: number; TP: number; FLIP: number; OTHER: number };
  equityCurve: number[];
  signals: AutotradeSignal[];
};

/** Backend-computed strategy stats + equity + signal list (for history / backtest). */
export async function fetchSignalAnalytics(params?: {
  resolution?: string;
  from?: string;
  to?: string;
}): Promise<SignalAnalytics> {
  const res = await api.get<SignalAnalytics>("/autotrade-signals/analytics", {
    params: params ?? {},
  });
  return res.data;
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

/**
 * P&L in risk units (R). −1R = stop hit, +2R = TP at configured 1:2.
 * Uses stopLoss distance from entry as 1R.
 */
export function computeSignalPnlR(
  signal: Pick<
    AutotradeSignal,
    "signalType" | "entryPrice" | "stopLoss" | "exitPrice" | "pnlR" | "status"
  >,
  currentPrice: number | null,
): number | null {
  if (
    signal.status === "EXITED" &&
    signal.pnlR != null &&
    Number.isFinite(Number(signal.pnlR))
  ) {
    return Number(signal.pnlR);
  }
  const entry = signal.entryPrice != null ? Number(signal.entryPrice) : null;
  const sl = signal.stopLoss != null ? Number(signal.stopLoss) : null;
  const exit =
    signal.status === "EXITED" && signal.exitPrice != null
      ? Number(signal.exitPrice)
      : currentPrice;
  if (entry == null || sl == null || exit == null || entry <= 0) return null;
  const risk = Math.abs(entry - sl);
  if (risk <= 0) return null;
  const move =
    signal.signalType === "BUY" ? exit - entry : entry - exit;
  return move / risk;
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
