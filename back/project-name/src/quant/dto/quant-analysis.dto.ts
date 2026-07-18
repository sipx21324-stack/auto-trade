// ─── Candle Data ─────────────────────────────────────────────────────────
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

// ─── Heikin-Ashi Signal ─────────────────────────────────────────────────
export interface HeikinAshiSignal {
  previousColor: 'green' | 'red';
  currentColor: 'green' | 'red';
  bodySize: number;
  upperShadow: number;
  lowerShadow: number;
  isShadowless: boolean;
  reversalStrength: number; // 0-100
}

// ─── Ichimoku ───────────────────────────────────────────────────────────
export interface IchimokuData {
  tenkan: number;
  kijun: number;
  senkouA: number;
  senkouB: number;
  cloudColor: 'green' | 'red';
  distanceToCloud: number;
  priceAboveCloud: boolean;
}

// ─── RSI ────────────────────────────────────────────────────────────────
export interface RSIData {
  current: number;
  previous: number;
  slope: number;
  divergence: 'bullish' | 'bearish' | 'none';
}

// ─── MACD ───────────────────────────────────────────────────────────────
export interface MACDData {
  macd: number;
  signal: number;
  histogram: number;
  histogramSlope: number;
  cross: 'bullish' | 'bearish' | 'none';
}

// ─── Volume ─────────────────────────────────────────────────────────────
export interface VolumeData {
  current: number;
  average20: number;
  spike: boolean;
  delta: number;
}

// ─── ATR ────────────────────────────────────────────────────────────────
export interface ATRData {
  atr14: number;
  atr50: number;
}

// ─── EMA ────────────────────────────────────────────────────────────────
export interface EMAData {
  ema20: number;
  ema50: number;
  ema200: number;
}

// ─── Market Structure ───────────────────────────────────────────────────
export interface MarketStructureData {
  higherHigh: boolean;
  higherLow: boolean;
  lowerHigh: boolean;
  lowerLow: boolean;
  breakOfStructure: 'bullish' | 'bearish' | 'none';
  choch: 'bullish' | 'bearish' | 'none';
  liquiditySweep: boolean;
}

// ─── Support / Resistance ───────────────────────────────────────────────
export interface SupportResistanceData {
  nearestResistance: number;
  resistanceDistance: number; // %
  nearestSupport: number;
  supportDistance: number; // %
}

// ─── Order Flow ─────────────────────────────────────────────────────────
export interface OrderFlowData {
  openInterest: number | null;
  fundingRate: number | null;
  longShortRatio: number | null;
  liquidation: {
    longLiquidation: number | null;
    shortLiquidation: number | null;
  };
}

// ─── Higher Timeframe Trend ─────────────────────────────────────────────
export interface HigherTimeframeTrend {
  m15: 'bullish' | 'bearish' | 'neutral';
  h1: 'bullish' | 'bearish' | 'neutral';
  h4: 'bullish' | 'bearish' | 'neutral';
}

// ─── Trading Session ────────────────────────────────────────────────────
export interface TradingSessionData {
  currentSession: 'asia' | 'london' | 'new_york' | 'off_hours';
  hour: number;
  minute: number;
}

// ─── Departure Scores ───────────────────────────────────────────────────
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

// ─── AI Analysis Result ─────────────────────────────────────────────────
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

// ─── Full Quant Snapshot (what we send to AI) ───────────────────────────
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
    trend24h: 'bullish' | 'bearish' | 'neutral';
    change24h: number;
  };
}

// ─── Request DTO ────────────────────────────────────────────────────────
export interface QuantAnalysisRequestDto {
  symbol?: string; // default: btc_usdt
  resolution?: string; // default: '5' (5m)
}