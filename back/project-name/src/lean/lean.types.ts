/** Lean-compatible strategy / backtest types (CELORAX engine v1). */

export type LeanIndicator =
  | 'rsi'
  | 'ema_cross'
  | 'ichimoku_cloud'
  | 'macd'
  | 'ha_trend';

export type LeanStrategySpec = {
  name: string;
  symbol: string;
  resolution: string;
  bars: number;
  sideBias: 'long' | 'short' | 'both';
  entry: {
    indicator: LeanIndicator;
    rsiBuyBelow?: number;
    rsiSellAbove?: number;
    emaFast?: number;
    emaSlow?: number;
  };
  exit: {
    takeProfitPct: number;
    stopLossPct: number;
    rsiExitLongAbove?: number;
    rsiExitShortBelow?: number;
  };
  leverage: number;
  rationale?: string;
};

export type LeanTrade = {
  side: 'long' | 'short';
  entryTime: string;
  exitTime: string;
  entryPrice: number;
  exitPrice: number;
  pnlPct: number;
  reason: string;
};

export type LeanBacktestMetrics = {
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  totalPnlPct: number;
  maxDrawdownPct: number;
  profitFactor: number | null;
  avgTradePct: number;
  avgWinPct: number;
  avgLossPct: number;
  expectancyPct: number;
  sharpeApprox: number | null;
  bars: number;
  start: string | null;
  end: string | null;
};

export type LeanBacktestResult = {
  spec: LeanStrategySpec;
  metrics: LeanBacktestMetrics;
  equityCurve: Array<{ t: string; equity: number }>;
  sampleTrades: LeanTrade[];
};

export type LeanAiReview = {
  verdict: 'deploy_demo' | 'iterate' | 'reject';
  score: number;
  summary: string;
  strengths: string[];
  weaknesses: string[];
  nextTweaks: string[];
};

export type LeanPipelineResult = {
  runId: number;
  prompt: string;
  spec: LeanStrategySpec;
  backtest: LeanBacktestResult;
  review: LeanAiReview;
  paper?: { status: string; detail?: string };
};
