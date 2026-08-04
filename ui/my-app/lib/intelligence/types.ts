export type IntelSummary = {
  netWorth: number;
  cash: number;
  unrealizedPnl: number;
  todayPnl: number;
  monthlyPnl: number;
  monthlyReturn: number;
  openPositions: number;
  pendingOrders: number;
  accounts: number;
  aiStatus: string;
  riskScore: number;
  cumulativePnl: number;
  growthPct: number;
  maxDrawdownPct: number;
};

export type EquityPoint = {
  t: string;
  equity: number;
  balance: number;
  drawdownPct: number;
  pnl: number;
};

export type IntelPerformance = {
  startingEquity: number;
  endingEquity: number;
  cumulativePnl: number;
  growthPct: number;
  maxDrawdownPct: number;
  currentDrawdownPct: number;
  cagr: number;
  equityCurve: EquityPoint[];
  balanceCurve: Array<{ t: string; balance: number }>;
  drawdownCurve: Array<{ t: string; drawdownPct: number }>;
  dailyGain: Array<{ date: string; pnl: number }>;
  monthlyGain: Array<{ month: string; pnl: number }>;
  trades: number;
};

export type IntelAsset = {
  symbol: string;
  allocation: number;
  averageEntry: number;
  currentValue: number;
  unrealizedPnl: number;
  realizedPnl: number;
  roi: number;
  quantity: number;
  openCount: number;
};

export type IntelPosition = {
  id: number;
  symbol: string;
  side: string;
  status: string;
  quantity: number;
  entryPrice: number;
  closePrice: number | null;
  leverage: number;
  realizedPnl: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  strategy: string;
  accountId: number;
  createdAt: string;
  updatedAt: string;
};

export type IntelRisk = {
  currentDrawdownPct: number;
  maxDrawdownPct: number;
  dailyPnl: number;
  weeklyPnl: number;
  exposure: number;
  marginUsed: number;
  cash: number;
  leverage: number;
  liquidationDistancePct: number | null;
  openPositions: number;
  riskScore: number;
  riskLabel: string;
};

export type IntelAnalytics = {
  byHour: Array<{ hour: number; pnl: number; trades: number }>;
  byWeekday: Array<{ weekday: number; pnl: number; trades: number }>;
  byMonth: Array<{ month: string; pnl: number; trades: number }>;
  bySymbol: Array<{ symbol: string; pnl: number; trades: number }>;
  byStrategy: Array<{ strategy: string; pnl: number; trades: number }>;
  byExchange: Array<{ exchange: string; pnl: number; trades: number }>;
};

export type IntelAgent = {
  id: string;
  name: string;
  profit: number;
  winrate: number;
  drawdown: number;
  trades: number;
  status: string;
  confidence: number;
  platform?: boolean;
};

export type IntelInsight = {
  id: string;
  tone: "info" | "positive" | "warning";
  text: string;
};

export type IntelStatistics = {
  trades: number;
  winRate: number;
  lossRate: number;
  expectancy: number;
  averageRr: number;
  profitFactor: number;
  recoveryFactor: number;
  sharpe: number;
  sortino: number;
  calmar: number;
  volatility: number;
  largestWin: number;
  largestLoss: number;
  consecutiveWins: number;
  consecutiveLosses: number;
  averageHoldHours: number;
  maxDrawdownPct: number;
  growthPct: number;
  cumulativePnl: number;
  commission: number;
  fundingFee: number;
  slippage: number;
};
