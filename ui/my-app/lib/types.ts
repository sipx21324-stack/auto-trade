export type AccountType = "demo" | "real";

export type Account = {
  id: number;
  label: string;
  type: AccountType;
  balance: number | string;
  frozenBalance: number | string;
  currency: string;
  isActive: boolean;
  userId: number;
  user?: { id: number; name: string; email: string } | null;
  createdAt: string;
  updatedAt: string;
};

export type Side = "long" | "short";
export type OrderType = "market" | "limit" | "stop";
export type PositionStatus = "open" | "closed";

export type Position = {
  id: number;
  symbol: string;
  side: Side;
  orderType: OrderType;
  triggerPrice: number | null;
  accountId: number;
  userId: number;
  quantity: number | string;
  entryPrice: number | string;
  fillPrice: number | string;
  leverage: number;
  stopLoss: number | null;
  takeProfit: number | null;
  status: PositionStatus;
  closePrice: number | null;
  realizedPnl: number | null;
  createdAt: string;
  updatedAt: string;
};

export type BetStatus = "PENDING" | "OPEN" | "WON" | "LOST" | "CANCELLED";
export type BetDirection = "BUY" | "SELL" | "AUTO";
export type BetResolution = "5" | "30";

/** Authenticated user profile returned by /auth/profile. */
export type ProfileUser = {
  id: number;
  name: string;
  email: string;
  role?: { name: string; slug: string } | null;
  telegramId?: string | null;
  telegramUsername?: string | null;
};

/** A community "bet" placed against an upcoming/active autotrade signal. */
export type AutoSubscription = {
  id: number;
  userId: string;
  accountId: number;
  resolution: string;
  amount: number;
  riskPercent?: number;
  leverage: number;
  status: string;
  createdAt: string;
  updatedAt: string;
};

export type Bet = {
  id: number;
  userId: string;
  accountId: number | null;
  betDirection: BetDirection;
  amount: number;
  frozenAmount: number | null;
  leverage: number;
  status: BetStatus;
  resolution: BetResolution;
  entryPrice: number | null;
  resultPrice: number | null;
  pnlPercentage: number | null;
  signalId: number | null;
  message: string | null;
  createdAt: string;
};