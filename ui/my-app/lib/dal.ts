import "server-only";
import { getAdminToken } from "./session";
import type { Account, Position } from "./types";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

export type AdminUser = {
  id: number;
  name: string;
  email: string;
  roleId: number | null;
  role: { id: number; name: string; slug: string } | null;
};

/**
 * Verifies the admin session by calling the backend's /auth/me endpoint
 * with the JWT stored in the HttpOnly cookie. Returns null if unauthorized.
 * This is the single source of truth for "is this request an admin?".
 */
export async function verifyAdminSession(): Promise<AdminUser | null> {
  const token = await getAdminToken();
  if (!token) return null;

  try {
    const res = await fetch(`${BACKEND_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const user = (await res.json()) as AdminUser;
    if (user?.role?.slug !== "admin") return null;
    return user;
  } catch {
    return null;
  }
}

export type AdminUserListItem = {
  id: number;
  name: string;
  email: string;
  roleId: number | null;
  role: { id: number; name: string; slug: string } | null;
  createdAt: string;
  updatedAt: string;
};

/**
 * Fetches the user list from the backend using the admin's JWT.
 * Server-side only — the token never reaches the client.
 */
export async function getAdminUsers(): Promise<AdminUserListItem[]> {
  const token = await getAdminToken();
  if (!token) return [];

  try {
    const res = await fetch(`${BACKEND_URL}/users`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    return (await res.json()) as AdminUserListItem[];
  } catch {
    return [];
  }
}

export async function getAdminAccounts(): Promise<Account[]> {
  const token = await getAdminToken();
  if (!token) return [];

  try {
    const res = await fetch(`${BACKEND_URL}/accounts`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    return (await res.json()) as Account[];
  } catch {
    return [];
  }
}

export async function createAdminAccount(
  body: Record<string, unknown>,
): Promise<void> {
  const token = await getAdminToken();
  if (!token) throw new Error("unauthenticated");

  const res = await fetch(`${BACKEND_URL}/accounts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(data.message ?? "Failed to create account");
  }
}

export async function deleteAdminAccount(id: number): Promise<void> {
  const token = await getAdminToken();
  if (!token) throw new Error("unauthenticated");

  const res = await fetch(`${BACKEND_URL}/accounts/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error("Failed to delete account");
}

export async function getAdminPositions(): Promise<Position[]> {
  const token = await getAdminToken();
  if (!token) return [];

  try {
    const res = await fetch(`${BACKEND_URL}/positions`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    return (await res.json()) as Position[];
  } catch {
    return [];
  }
}

export type WalletDepositView = {
  id: number;
  network?: "trc20" | "bep20" | "erc20";
  txId: string;
  address: string;
  accountId: number;
  userId: number;
  amount: number;
  status: "pending" | "credited" | "ignored";
  blockNumber: number;
  createdAt: string;
};

export type WalletStateView = {
  nextIndex: number;
  lastBlock: number;
  addresses: number;
};

/** HD wallet overview for the admin panel. */
export async function getWalletState(): Promise<WalletStateView | null> {
  const token = await getAdminToken();
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND_URL}/wallet/admin/state`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return (await res.json()) as WalletStateView;
  } catch {
    return null;
  }
}

/** Recent on-chain USDT-TRC20 deposits detected by the watcher. */
export async function getWalletDeposits(): Promise<WalletDepositView[]> {
  const token = await getAdminToken();
  if (!token) return [];
  try {
    const res = await fetch(`${BACKEND_URL}/wallet/admin/deposits`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    return (await res.json()) as WalletDepositView[];
  } catch {
    return [];
  }
}

/** Deposit log for a specific account. */
export async function getAccountDeposits(accountId: number): Promise<WalletDepositView[]> {
  const token = await getAdminToken();
  if (!token) return [];
  try {
    const res = await fetch(`${BACKEND_URL}/wallet/admin/deposits/${accountId}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    return (await res.json()) as WalletDepositView[];
  } catch {
    return [];
  }
}

export type RealAccountWalletView = {
  account: {
    id: number;
    label: string;
    type: string;
    balance: number;
    currency: string;
    isActive: boolean;
    userId: number;
    user?: { id: number; name: string; email: string } | null;
  };
  /** Per-network deposit addresses (trc20 / bep20 / erc20). */
  addresses?: Partial<Record<"trc20" | "bep20" | "erc20", string>>;
  /** Per-network on-chain USDT balances. */
  onChainUsdtByNetwork?: Partial<Record<"trc20" | "bep20" | "erc20", number>>;
  /**
   * Backend currently returns `onChainUsdt` as either a single TRC20 number
   * (legacy) or a per-network map. Prefer `addresses` + map when present.
   */
  onChainUsdt:
    | number
    | null
    | Partial<Record<"trc20" | "bep20" | "erc20", number>>;
  /** @deprecated TRC20-only legacy field */
  address: string | null;
  onChainTrx: number | null;
};

/** Real accounts enriched with multi-network deposit addresses + balances. */
export async function getRealAccountsWithWallet(): Promise<
  RealAccountWalletView[]
> {
  const token = await getAdminToken();
  if (!token) return [];
  try {
    const res = await fetch(`${BACKEND_URL}/wallet/admin/real-accounts`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    return (await res.json()) as RealAccountWalletView[];
  } catch {
    return [];
  }
}

export type AutoSubscriptionView = {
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

/** All "Start on Auto" subscriptions (admin-only). */
export async function getAdminAutoSubscriptions(): Promise<AutoSubscriptionView[]> {
  const token = await getAdminToken();
  if (!token) throw new Error("unauthenticated");
  const res = await fetch(`${BACKEND_URL}/auto-subscriptions`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error("Access denied");
  }
  if (!res.ok) {
    throw new Error("Failed to fetch auto subscriptions.");
  }
  return (await res.json()) as AutoSubscriptionView[];
}
