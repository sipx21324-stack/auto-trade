/** `challenge` is a legacy alias for `prop` (normalized on read). */
export type AccountType =
  | "demo"
  | "real"
  | "prop"
  | "autotrade"
  | "challenge"
  | "copy";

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
  realizedPnl: number | string | null;
  createdAt: string;
  updatedAt: string;
};

export type BetStatus = "PENDING" | "OPEN" | "WON" | "LOST" | "CANCELLED";
export type BetDirection = "BUY" | "SELL" | "AUTO";
export type BetResolution = "30";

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
  prepareStatus?: "idle" | "preparing" | "ready" | "failed";
  allocateUsd?: number | null;
  creditedUsd?: number | null;
  feeUsd?: number | null;
  prepareError?: string | null;
  preparedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PrepareRealStatus = {
  status: "idle" | "preparing" | "ready" | "failed" | string;
  allocateUsd: number | null;
  creditedUsd: number | null;
  feeUsd: number | null;
  error: string | null;
  autoActive: boolean;
  preparedAt: string | null;
  riskPercent?: number | null;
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
  realizedPnlUsd?: number | null;
  exitReason?: string | null;
  signalId: number | null;
  message: string | null;
  exchangeVenue?: string | null;
  exchangeOrderId?: string | null;
  exchangeContracts?: number | null;
  exchangeContractMult?: number | null;
  createdAt: string;
};