import "server-only";
import { getUserToken } from "./session";
import type { Position } from "./types";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

async function authedFetch(path: string, init?: RequestInit) {
  const token = await getUserToken();
  if (!token) throw new Error("unauthenticated");
  return fetch(`${BACKEND_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
}

export async function getUserPositions(): Promise<Position[]> {
  try {
    const res = await authedFetch("/positions");
    if (!res.ok) return [];
    return (await res.json()) as Position[];
  } catch {
    return [];
  }
}

export type OpenPositionInput = {
  symbol: string;
  side: "long" | "short";
  orderType?: "market" | "limit" | "stop";
  triggerPrice?: number;
  accountId: number;
  quantity: number;
  entryPrice?: number;
  leverage: number;
  stopLoss?: number;
  takeProfit?: number;
};

export async function openPosition(
  input: OpenPositionInput,
): Promise<Position> {
  const res = await authedFetch("/positions", {
    method: "POST",
    body: JSON.stringify({
      symbol: input.symbol,
      side: input.side,
      orderType: input.orderType ?? "market",
      triggerPrice: input.triggerPrice,
      accountId: input.accountId,
      quantity: input.quantity,
      entryPrice: input.entryPrice,
      leverage: input.leverage,
      stopLoss: input.stopLoss,
      takeProfit: input.takeProfit,
    }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message ?? "Failed to open position");
  }
  return (await res.json()) as Position;
}

export async function closePosition(
  id: number,
  price?: number,
): Promise<Position> {
  const res = await authedFetch(`/positions/${id}/close`, {
    method: "POST",
    body: JSON.stringify(price != null ? { price } : {}),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message ?? "Failed to close position");
  }
  return (await res.json()) as Position;
}
