"use client";

import { api } from "./api-client";
import type { Bet, AutoSubscription, PrepareRealStatus } from "./types";

/**
 * Anonymous visitor id used for community betting (no login required).
 * Persisted in localStorage so a visitor's bet history survives reloads.
 */
export function getAnonymousUserId(): string {
  if (typeof window === "undefined") return "anon";
  let id = localStorage.getItem("bet_user_id");
  if (!id) {
    id = `user_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem("bet_user_id", id);
  }
  return id;
}

export async function fetchMyBets(userId: string): Promise<Bet[]> {
  const res = await api.get<Bet[]>("/bets", { params: { userId } });
  return res.data;
}

/**
 * Active (PENDING) bets. Pass `userId` to scope to a single user's book
 * (anonymous id or `u:<id>`); omit it to fetch the community-wide list
 * (used by the order-book / PnL summary widgets).
 */
export async function fetchActiveBets(userId?: string): Promise<Bet[]> {
  const res = await api.get<Bet[]>("/bets/active", {
    params: userId ? { userId } : {},
  });
  return res.data;
}

/**
 * Open (OPEN) bets. Same scoping rules as `fetchActiveBets`.
 */
export async function fetchOpenBets(userId?: string): Promise<Bet[]> {
  const res = await api.get<Bet[]>("/bets/open", {
    params: userId ? { userId } : {},
  });
  return res.data;
}

export async function fetchBetsBySignal(signalId: number): Promise<Bet[]> {
  const res = await api.get<Bet[]>(`/bets/by-signal/${signalId}`);
  return res.data;
}

export async function placeBet(
  userId: string,
  amount: number,
  leverage?: number,
  accountId?: number | null,
  resolution?: string,
): Promise<Bet> {
  const res = await api.post<Bet>("/bets", {
    userId,
    amount,
    leverage,
    accountId: accountId ?? undefined,
    resolution: resolution ?? "30",
  });
  return res.data;
}

/**
 * Admin-only: closes all of a specific user's positions. `targetUserId`
 * must be supplied so an admin cannot wipe every user's book at once.
 */
export async function closeAllBets(targetUserId: string): Promise<{ closed: Bet[]; cancelled: Bet[] }> {
  const res = await api.post<{ closed: Bet[]; cancelled: Bet[] }>("/bets/close-all", {
    targetUserId,
  });
  return res.data;
}

export async function cancelBet(betId: number): Promise<void> {
  await api.post(`/bets/${betId}/cancel`);
}

/**
 * Closes a single position. The backend enforces ownership: a regular user
 * can only close their own bet, an admin may close any by passing the bet's
 * `userId` as `targetUserId`.
 */
export async function closeBet(betId: number, targetUserId?: string): Promise<void> {
  await api.post(`/bets/${betId}/close`, targetUserId ? { targetUserId } : {});
}

/** Shortens a raw user/bot id into a display-friendly label. */
export function maskUserId(userId: string): string {
  if (userId.startsWith("bot_")) {
    return userId.replace("bot_", "").replace("_autotrade", "");
  }
  if (userId.length <= 6) return userId;
  return `${userId.slice(0, 4)}...${userId.slice(-3)}`;
}

/* ──────────── Auto Subscriptions ──────────── */

export async function setAutoSubscription(payload: {
  accountId: number;
  resolution: string;
  amount?: number;
  leverage?: number;
  riskPercent?: number;
}): Promise<AutoSubscription> {
  const res = await api.post<AutoSubscription>("/auto-subscriptions", payload);
  return res.data;
}

export async function stopAutoSubscription(resolution: string): Promise<void> {
  await api.delete(`/auto-subscriptions/${resolution}`);
}

export async function fetchMyAutoSubscriptions(): Promise<AutoSubscription[]> {
  const res = await api.get<AutoSubscription[]>("/auto-subscriptions/mine");
  return res.data;
}

export async function prepareRealAuto(payload: {
  accountId: number;
  resolution: string;
  riskPercent: number;
}): Promise<PrepareRealStatus> {
  const res = await api.post<PrepareRealStatus>(
    "/auto-subscriptions/prepare-real",
    payload,
  );
  return res.data;
}

export async function fetchPrepareRealStatus(params: {
  accountId: number;
  resolution: string;
}): Promise<PrepareRealStatus> {
  const res = await api.get<PrepareRealStatus>(
    "/auto-subscriptions/prepare-status",
    { params },
  );
  return res.data;
}

/** On-chain HD deposit wallet balances (user hot wallet before Toobit transfer). */
export type DepositWalletStatus = {
  accountBalance: number;
  onChainUsdt: number;
  onChainTrx: number;
  address: string | null;
  networks?: Array<{
    network: string;
    address: string | null;
    onChainUsdt: number;
  }>;
};

export async function fetchAccountDepositStatus(
  accountId: number,
): Promise<DepositWalletStatus | null> {
  try {
    const res = await api.get<DepositWalletStatus>(
      `/wallet/accounts/${accountId}/deposit-status`,
    );
    return res.data;
  } catch {
    return null;
  }
}

/** Shared platform Toobit futures USDT (admin-only; null for normal users). */
export async function fetchToobitFuturesUsdt(): Promise<{
  available: number;
  balance: number;
  positionMargin: number;
  unrealizedPnl: number;
} | null> {
  try {
    const res = await api.get<{
      available: number;
      balance: number;
      positionMargin: number;
      unrealizedPnl: number;
    }>("/toobit/admin/futures");
    return res.data;
  } catch {
    return null;
  }
}
