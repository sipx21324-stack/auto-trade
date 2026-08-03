"use server";

import { getAdminToken } from "@/lib/session";
import { revalidatePath } from "next/cache";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

async function adminFetch(path: string, init?: RequestInit) {
  const token = await getAdminToken();
  if (!token) return { ok: false as const, error: "Not authenticated" };

  try {
    const res = await fetch(`${BACKEND_URL}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
    const body = await res.json().catch(() => null);
    if (res.status === 401) return { ok: false as const, error: "Unauthorized" };
    if (res.status === 403)
      return { ok: false as const, error: "Admin access required" };
    if (!res.ok) {
      const msg =
        body?.message ??
        body?.error ??
        (Array.isArray(body?.message) ? body.message.join(", ") : null) ??
        `Request failed (${res.status})`;
      return { ok: false as const, error: String(msg), body };
    }
    return { ok: true as const, data: body };
  } catch {
    return { ok: false as const, error: "Cannot reach the server" };
  }
}

export type GasWalletStatus = {
  network: "bep20";
  nativeSymbol: "BNB";
  address: string;
  balance: number;
  source: "env" | "hd";
  hdIndex: number | null;
  minBnb: number;
  topupBnb: number;
  explorerUrl: string;
  funded: boolean;
};

export type ToobitPreview = {
  accountId: number;
  network: string;
  exchange: string;
  fromAddress: string;
  onChainUsdt: number;
  nativeBalance: number;
  nativeSymbol: string;
  needsGasTopup?: boolean;
  gasWallet?: GasWalletStatus | null;
  toobitDeposit: {
    address: string;
    memo: string | null;
    coin: string;
    chainType: string;
    minQuantity: string | null;
    canDeposit: boolean;
  };
  toobitSpotUsdt: number;
};

export async function previewTransferToToobit(
  accountId: number,
  network: "bep20" | "erc20" = "bep20",
) {
  return adminFetch(
    `/wallet/admin/transfer-to-toobit/preview?accountId=${accountId}&network=${network}`,
  );
}

export async function transferToToobit(input: {
  accountId: number;
  network?: "bep20" | "erc20";
  amount: number;
}) {
  const res = await adminFetch("/wallet/admin/transfer-to-toobit", {
    method: "POST",
    body: JSON.stringify({
      accountId: input.accountId,
      network: input.network ?? "bep20",
      amount: input.amount,
    }),
  });
  if (res.ok) {
    revalidatePath(`/adminpanel/accounts/${input.accountId}/wallet-log`);
  }
  return res;
}

export async function getToobitSpotBalance() {
  return adminFetch("/toobit/admin/spot");
}

export async function getToobitFuturesBalance() {
  return adminFetch("/toobit/admin/futures");
}

export async function getToobitFuturesPositions(symbol = "BTC-SWAP-USDT") {
  return adminFetch(
    `/toobit/admin/futures/positions?symbol=${encodeURIComponent(symbol)}`,
  );
}

export async function transferToobitInternal(input: {
  direction: "spot_to_futures" | "futures_to_spot";
  amount: number;
  accountId?: number;
}) {
  return adminFetch("/toobit/admin/transfer", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** USDT-M futures market open: margin × leverage = notional */
export async function toobitFuturesOrder(input: {
  side: "long" | "short";
  marginUsdt: number;
  leverage: number;
  symbol?: string;
  accountId?: number;
  betId?: number;
}) {
  return adminFetch("/toobit/admin/futures/order", {
    method: "POST",
    body: JSON.stringify({
      side: input.side,
      marginUsdt: input.marginUsdt,
      leverage: input.leverage,
      symbol: input.symbol ?? "BTC-SWAP-USDT",
      accountId: input.accountId,
      betId: input.betId,
    }),
  });
}

export async function toobitFuturesClose(input: {
  side: "LONG" | "SHORT";
  symbol?: string;
  accountId?: number;
  betId?: number;
}) {
  return adminFetch("/toobit/admin/futures/close", {
    method: "POST",
    body: JSON.stringify({
      side: input.side,
      symbol: input.symbol ?? "BTC-SWAP-USDT",
      accountId: input.accountId,
      betId: input.betId,
    }),
  });
}

export async function getBscGasWallet() {
  return adminFetch("/wallet/admin/gas-wallet");
}

/** Manual BNB top-up from master gas wallet → account BEP20 address */
export async function topupAccountBnb(input: {
  accountId: number;
  amount?: number;
}) {
  const res = await adminFetch("/wallet/admin/gas-wallet/topup", {
    method: "POST",
    body: JSON.stringify({
      accountId: input.accountId,
      amount: input.amount,
    }),
  });
  if (res.ok) {
    revalidatePath(`/adminpanel/accounts/${input.accountId}/wallet-log`);
  }
  return res;
}

/** buy: amount = USDT to spend; sell: amount = BTC quantity */
export async function toobitBtcOrder(input: {
  side: "buy" | "sell";
  amount: number;
}) {
  return adminFetch("/toobit/admin/order", {
    method: "POST",
    body: JSON.stringify({
      symbol: "BTCUSDT",
      side: input.side,
      amount: input.amount,
    }),
  });
}

export type LbankPreview = {
  accountId: number;
  network: string;
  fromAddress: string;
  onChainUsdt: number;
  nativeBalance: number;
  nativeSymbol: string;
  lbankSpotUsdt: number;
  lbankDeposit: {
    address: string;
    networkName: string;
  };
};

export async function previewTransferToLbank(
  accountId: number,
  network: "bep20" | "erc20" = "bep20",
) {
  return adminFetch(
    `/wallet/admin/transfer-to-lbank/preview?accountId=${accountId}&network=${network}`,
  );
}

export async function transferToLbank(input: {
  accountId: number;
  network?: "bep20" | "erc20";
  amount: number;
}) {
  const res = await adminFetch("/wallet/admin/transfer-to-lbank", {
    method: "POST",
    body: JSON.stringify({
      accountId: input.accountId,
      network: input.network ?? "bep20",
      amount: input.amount,
    }),
  });
  if (res.ok) {
    revalidatePath(`/adminpanel/accounts/${input.accountId}/wallet-log`);
  }
  return res;
}

export async function getLbankSpotBalance() {
  return adminFetch("/market/admin/lbank-spot");
}

/** buy: amount = USDT to spend; sell: amount = BTC quantity */
export async function lbankBtcOrder(input: {
  side: "buy" | "sell";
  amount: number;
}) {
  return adminFetch("/market/admin/lbank-order", {
    method: "POST",
    body: JSON.stringify({
      symbol: "btc_usdt",
      side: input.side,
      amount: input.amount,
    }),
  });
}

/** Admin: manually credit or debit ledger USDT for an account. */
export async function adminManualLedgerAdjust(input: {
  accountId: number;
  amount: number;
  kind: "deposit" | "withdrawal";
  note: string;
}) {
  const amount = Number(input.amount);
  if (!(amount > 0) || !Number.isFinite(amount)) {
    return { ok: false as const, error: "Enter a valid amount greater than 0" };
  }
  if (!Number.isFinite(input.accountId) || input.accountId <= 0) {
    return { ok: false as const, error: "Invalid account" };
  }

  const note = String(input.note ?? "").trim();
  if (!note) {
    return {
      ok: false as const,
      error: "Note is required (e.g. Admin manual credit)",
    };
  }

  const path =
    input.kind === "deposit"
      ? `/accounts/${input.accountId}/deposit`
      : `/accounts/${input.accountId}/withdraw`;

  const res = await adminFetch(path, {
    method: "POST",
    body: JSON.stringify({
      amount,
      currency: "USDT",
      note,
    }),
  });

  if (res.ok) {
    revalidatePath(`/adminpanel/accounts/${input.accountId}/wallet-log`);
    revalidatePath("/adminpanel/accounts");
  }
  return res;
}
