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
 * Verifies the admin session by calling the backend's /auth/profile endpoint
 * with the JWT stored in the HttpOnly cookie, then checking the role slug.
 * Uses /auth/profile (any authenticated user) rather than /auth/me so a
 * misconfigured Roles list on /me cannot lock staff out of the panel.
 */
const STAFF_SLUGS = new Set(["super_admin", "admin", "support"]);

export function isStaffRole(slug?: string | null): boolean {
  return !!slug && STAFF_SLUGS.has(slug);
}

export function canManageUsers(slug?: string | null): boolean {
  return slug === "super_admin" || slug === "admin";
}

export async function verifyAdminSession(): Promise<AdminUser | null> {
  const token = await getAdminToken();
  if (!token) return null;

  try {
    const res = await fetch(`${BACKEND_URL}/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const user = (await res.json()) as AdminUser;
    if (!isStaffRole(user?.role?.slug)) return null;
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
  isActive?: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
  googleId?: string | null;
  telegramId?: string | null;
  kycStatus?: string;
};

export type AdminUsersQuery = {
  q?: string;
  role?: string;
  status?: "all" | "active" | "inactive";
  auth?: "all" | "google" | "telegram" | "password" | "oauth";
  kyc?: "all" | "none" | "pending" | "approved" | "rejected";
  createdFrom?: string;
  createdTo?: string;
  lastLoginFrom?: string;
  lastLoginTo?: string;
  neverLoggedIn?: boolean;
  sort?:
    | "id"
    | "name"
    | "email"
    | "createdAt"
    | "updatedAt"
    | "lastLoginAt";
  order?: "asc" | "desc";
  page?: number;
  limit?: number;
};

export type AdminUsersPage = {
  items: AdminUserListItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

/**
 * Fetches a paginated, filtered user list from the backend using the admin JWT.
 * Server-side only — the token never reaches the client.
 */
export async function getAdminUsers(
  query: AdminUsersQuery = {},
): Promise<AdminUsersPage> {
  const empty: AdminUsersPage = {
    items: [],
    total: 0,
    page: query.page ?? 1,
    limit: query.limit ?? 25,
    totalPages: 1,
  };
  const token = await getAdminToken();
  if (!token) return empty;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    if (value === false) continue;
    params.set(key, String(value));
  }

  try {
    const qs = params.toString();
    const res = await fetch(`${BACKEND_URL}/users${qs ? `?${qs}` : ""}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return empty;
    const data = (await res.json()) as AdminUsersPage | AdminUserListItem[];
    // Backward-compat if an old backend returns a bare array
    if (Array.isArray(data)) {
      return {
        items: data,
        total: data.length,
        page: 1,
        limit: data.length || 25,
        totalPages: 1,
      };
    }
    return {
      items: data.items ?? [],
      total: data.total ?? 0,
      page: data.page ?? 1,
      limit: data.limit ?? 25,
      totalPages: data.totalPages ?? 1,
    };
  } catch {
    return empty;
  }
}

export type AdminRole = {
  id: number;
  name: string;
  slug: string;
  permissions: string[];
};

export async function getAdminRoles(): Promise<AdminRole[]> {
  const token = await getAdminToken();
  if (!token) return [];

  try {
    const res = await fetch(`${BACKEND_URL}/roles`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    return (await res.json()) as AdminRole[];
  } catch {
    return [];
  }
}

export async function createAdminUser(body: {
  name: string;
  email: string;
  password: string;
  roleId: number;
}): Promise<void> {
  const token = await getAdminToken();
  if (!token) throw new Error("unauthenticated");

  const res = await fetch(`${BACKEND_URL}/users`, {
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
    const data = (await res.json().catch(() => ({}))) as {
      message?: string | string[];
    };
    const msg = Array.isArray(data.message)
      ? data.message.join(", ")
      : data.message;
    throw new Error(msg ?? "Failed to create user");
  }
}

export async function updateAdminUser(
  id: number,
  body: { roleId?: number; isActive?: boolean; password?: string },
): Promise<void> {
  const token = await getAdminToken();
  if (!token) throw new Error("unauthenticated");

  const res = await fetch(`${BACKEND_URL}/users/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as {
      message?: string | string[];
    };
    const msg = Array.isArray(data.message)
      ? data.message.join(", ")
      : data.message;
    throw new Error(msg ?? "Failed to update user");
  }
}

export async function getAdminAccounts(): Promise<Account[]> {
  const token = await getAdminToken();
  if (!token) return [];

  try {
    const res = await fetch(`${BACKEND_URL}/accounts/admin/all`, {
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

export type LedgerEntryView = {
  id: number;
  type: string;
  direction: "credit" | "debit";
  amount: number;
  balanceAfter: number | null;
  currency: string;
  status: string;
  accountId: number;
  userId: number;
  refTable: string | null;
  refId: number | null;
  externalTxId: string | null;
  meta: Record<string, unknown> | null;
  createdAt: string;
};

export type ExchangeOpView = {
  id: number;
  venue: string;
  op: string;
  accountId: number | null;
  userId: number | null;
  betId: number | null;
  amount: number | null;
  leverage: number | null;
  side: string | null;
  notional: number | null;
  externalId: string | null;
  status: string;
  realizedPnl: number | null;
  meta: Record<string, unknown> | null;
  createdAt: string;
};

export async function getAccountLedger(
  accountId: number,
): Promise<LedgerEntryView[]> {
  const token = await getAdminToken();
  if (!token) return [];
  try {
    const res = await fetch(
      `${BACKEND_URL}/wallet/admin/ledger/${accountId}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!res.ok) return [];
    return (await res.json()) as LedgerEntryView[];
  } catch {
    return [];
  }
}

export async function getExchangeOps(
  accountId?: number,
): Promise<ExchangeOpView[]> {
  const token = await getAdminToken();
  if (!token) return [];
  try {
    const q =
      accountId != null ? `?accountId=${accountId}` : "";
    const res = await fetch(`${BACKEND_URL}/wallet/admin/exchange-ops${q}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    return (await res.json()) as ExchangeOpView[];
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
  prepareStatus?: "idle" | "preparing" | "ready" | "failed" | string;
  prepareStage?: string | null;
  allocateUsd?: number | null;
  creditedUsd?: number | null;
  feeUsd?: number | null;
  prepareError?: string | null;
  preparedAt?: string | null;
  accountType?: string;
  accountLabel?: string;
  accountBalance?: number;
  accountFrozen?: number;
  /** On-chain USDT still on our HD deposit wallets (sum of networks). */
  walletOnChainUsdt?: number | null;
  /** Amount sent / credited toward Toobit for this prepare. */
  toobitSentUsd?: number | null;
  userEmail?: string | null;
  userName?: string | null;
  openBets?: number;
  liveArmed?: boolean;
  createdAt: string;
  updatedAt: string;
};

/** "Start on Auto" subscriptions (admin-only). Defaults to real accounts. */
export async function getAdminAutoSubscriptions(
  accountType: "real" | "demo" | "all" = "real",
): Promise<AutoSubscriptionView[]> {
  const token = await getAdminToken();
  if (!token) throw new Error("unauthenticated");
  const qs = new URLSearchParams({ accountType });
  const res = await fetch(`${BACKEND_URL}/auto-subscriptions?${qs}`, {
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
