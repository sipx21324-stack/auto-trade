"use client";

import { api } from "./api-client";

// ─── Types ──────────────────────────────────────────────────────────────

export interface OHLCV {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface HeikinAshiCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface HeikinAshiSignal {
  previousColor: "green" | "red";
  currentColor: "green" | "red";
  bodySize: number;
  upperShadow: number;
  lowerShadow: number;
  isShadowless: boolean;
  reversalStrength: number;
}

export interface IchimokuData {
  tenkan: number;
  kijun: number;
  senkouA: number;
  senkouB: number;
  cloudColor: "green" | "red";
  distanceToCloud: number;
  priceAboveCloud: boolean;
}

export interface RSIData {
  current: number;
  previous: number;
  slope: number;
  divergence: "bullish" | "bearish" | "none";
}

export interface MACDData {
  macd: number;
  signal: number;
  histogram: number;
  histogramSlope: number;
  cross: "bullish" | "bearish" | "none";
}

export interface VolumeData {
  current: number;
  average20: number;
  spike: boolean;
  delta: number;
}

export interface ATRData {
  atr14: number;
  atr50: number;
}

export interface EMAData {
  ema20: number;
  ema50: number;
  ema200: number;
}

export interface MarketStructureData {
  higherHigh: boolean;
  higherLow: boolean;
  lowerHigh: boolean;
  lowerLow: boolean;
  breakOfStructure: "bullish" | "bearish" | "none";
  choch: "bullish" | "bearish" | "none";
  liquiditySweep: boolean;
}

export interface SupportResistanceData {
  nearestResistance: number;
  resistanceDistance: number;
  nearestSupport: number;
  supportDistance: number;
}

export interface HigherTimeframeTrend {
  m15: "bullish" | "bearish" | "neutral";
  h1: "bullish" | "bearish" | "neutral";
  h4: "bullish" | "bearish" | "neutral";
}

export interface OrderFlowData {
  openInterest: number | null;
  fundingRate: number | null;
  longShortRatio: number | null;
  liquidation: {
    longLiquidation: number | null;
    shortLiquidation: number | null;
  };
}

export interface TradingSessionData {
  currentSession: "asia" | "london" | "new_york" | "off_hours";
  hour: number;
  minute: number;
}

export interface DepartureScores {
  momentum: number;
  impulse: number;
  trendAlignment: number;
  liquidity: number;
  volatility: number;
  continuation: number;
  reversal: number;
  risk: number;
}

export interface QuantSnapshot {
  timestamp: string;
  symbol: string;
  heikinAshi: HeikinAshiSignal;
  haCandles: HeikinAshiCandle[];
  realCandles: OHLCV[];
  ichimokuM5: IchimokuData;
  ichimokuM15: IchimokuData;
  rsi: RSIData;
  macd: MACDData;
  atr: ATRData;
  volume: VolumeData;
  ema: EMAData;
  marketStructure: MarketStructureData;
  supportResistance: SupportResistanceData;
  higherTimeframeTrend: HigherTimeframeTrend;
  orderFlow: OrderFlowData;
  tradingSession: TradingSessionData;
  btcStatus: {
    price: number;
    trend24h: "bullish" | "bearish" | "neutral";
    change24h: number;
  };
}

export interface AIAnalysisResult {
  departureScore: number;
  trendStrength: number;
  continuationProbability: number;
  fakeSignalProbability: number;
  expectedMove: string;
  confidence: number;
  stopLossQuality: number;
  takeProfitProbability: {
    TP1: number;
    TP2: number;
    TP3: number;
  };
  departureBreakdown: DepartureScores;
}

export interface QuantSnapshotEntity {
  id: number;
  symbol: string;
  resolution: string;
  timestamp: string;
  snapshot: QuantSnapshot;
  aiResult: AIAnalysisResult | null;
  departureScore: number | null;
  trendStrength: number | null;
  confidence: number | null;
  createdAt: string;
}

// ─── API Functions ──────────────────────────────────────────────────────

/** Build a live quant snapshot (stateless, no DB write). */
export async function fetchQuantSnapshot(
  symbol = "btc_usdt",
  resolution = "5",
): Promise<QuantSnapshot> {
  const res = await api.get<QuantSnapshot>("/quant/snapshot", {
    params: { symbol, resolution },
  });
  return res.data;
}

/** Run full quant analysis (snapshot + AI scores), persisted to DB. */
export async function runQuantAnalysis(
  symbol = "btc_usdt",
  resolution = "5",
): Promise<{ snapshot: QuantSnapshot; aiResult: AIAnalysisResult }> {
  const res = await api.get("/quant/analysis", {
    params: { symbol, resolution },
  });
  return res.data;
}

/** Get the latest persisted analysis from the DB. */
export async function fetchLatestQuantAnalysis(
  symbol = "btc_usdt",
  resolution = "5",
): Promise<QuantSnapshotEntity> {
  const res = await api.get<QuantSnapshotEntity>("/quant/latest", {
    params: { symbol, resolution },
  });
  return res.data;
}

/** Get quant analysis history (paginated). */
export async function fetchQuantHistory(
  symbol = "btc_usdt",
  resolution = "5",
  limit = 20,
): Promise<QuantSnapshotEntity[]> {
  const res = await api.get<QuantSnapshotEntity[]>("/quant/history", {
    params: { symbol, resolution, limit },
  });
  return res.data;
}

/** Get Heikin-Ashi signal and candles only. */
export async function fetchHeikinAshi(
  symbol = "btc_usdt",
  resolution = "5",
): Promise<{ signal: HeikinAshiSignal; haCandles: HeikinAshiCandle[]; realCandles: OHLCV[] }> {
  const res = await api.get("/quant/heikin-ashi", {
    params: { symbol, resolution },
  });
  return res.data;
}

/** Get Ichimoku cloud data for M5 and M15. */
export async function fetchIchimoku(
  symbol = "btc_usdt",
): Promise<{ m5: IchimokuData; m15: IchimokuData }> {
  const res = await api.get("/quant/ichimoku", {
    params: { symbol },
  });
  return res.data;
}

/** Get RSI, MACD, ATR, EMA, Volume indicators. */
export async function fetchIndicators(
  symbol = "btc_usdt",
  resolution = "5",
): Promise<{
  rsi: RSIData;
  macd: MACDData;
  atr: ATRData;
  ema: EMAData;
  volume: VolumeData;
}> {
  const res = await api.get("/quant/indicators", {
    params: { symbol, resolution },
  });
  return res.data;
}

/** Get market structure analysis. */
export async function fetchMarketStructure(
  symbol = "btc_usdt",
  resolution = "5",
): Promise<{
  marketStructure: MarketStructureData;
  supportResistance: SupportResistanceData;
  higherTimeframeTrend: HigherTimeframeTrend;
}> {
  const res = await api.get("/quant/market-structure", {
    params: { symbol, resolution },
  });
  return res.data;
}

/** Get departure score breakdown. */
export async function fetchDepartureScores(
  symbol = "btc_usdt",
  resolution = "5",
): Promise<AIAnalysisResult> {
  const res = await api.get<AIAnalysisResult>("/quant/departure-scores", {
    params: { symbol, resolution },
  });
  return res.data;
}

/** Get current trading session and BTC status. */
export async function fetchTradingSession(
  symbol = "btc_usdt",
): Promise<{
  session: TradingSessionData;
  btcStatus: { price: number; trend24h: string; change24h: number };
  orderFlow: OrderFlowData;
}> {
  const res = await api.get("/quant/session", {
    params: { symbol },
  });
  return res.data;
}