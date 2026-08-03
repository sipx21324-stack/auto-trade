"use server";

import { getAdminToken } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

async function adminFetch(path: string) {
  const token = await getAdminToken();
  if (!token) return { ok: false as const, error: "Not authenticated" };
  try {
    const res = await fetch(`${BACKEND_URL}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const msg =
        body?.message ?? body?.error ?? `Request failed (${res.status})`;
      return { ok: false as const, error: String(msg) };
    }
    return { ok: true as const, data: body };
  } catch {
    return { ok: false as const, error: "Cannot reach the server" };
  }
}

export type SpotMarketRow = {
  symbol: string;
  status: string;
  baseAsset: string;
  quoteAsset: string;
  baseAssetName: string;
  quoteAssetName: string;
  allowMargin: boolean;
  displayName?: string;
  iconUrl?: string | null;
  hasCustomIcon?: boolean;
  hasCustomName?: boolean;
  visible?: boolean;
};

export type SpotMarketsPayload = {
  count: number;
  serverTime: number | null;
  symbols: SpotMarketRow[];
};

export type SpotAssetDetail = {
  baseAsset: string;
  exchangeName: string;
  displayName: string | null;
  iconUrl: string | null;
  resolvedIconUrl: string | null;
  defaultIconUrl: string | null;
  description: string | null;
  website: string | null;
  visible: boolean;
  adminNote: string | null;
  pairs: Array<{
    symbol: string;
    quoteAsset: string;
    status: string;
    allowMargin: boolean;
  }>;
  updatedAt: string | null;
};

export type FuturesMarketRow = {
  symbol: string;
  status: string;
  underlying: string;
  quoteAsset: string;
  marginToken: string;
  inverse: boolean;
  index: string;
  contractMultiplier: number;
  categories: string[];
  isRwa: boolean;
  rwaType: string | null;
  assetClass: string;
  closingStartTime: string | null;
  closingEndTime: string | null;
  iconUrl?: string | null;
  displayName?: string | null;
  description?: string | null;
  website?: string | null;
  visible?: boolean;
  iconCustom?: boolean;
  hasCustomName?: boolean;
  hasCustomIcon?: boolean;
  adminNote?: string | null;
};

export type FuturesMarketsPayload = {
  count: number;
  serverTime: number | null;
  categories: string[];
  assetClasses: Record<string, number>;
  contracts: FuturesMarketRow[];
};

export type FuturesMarketDetail = {
  symbol: string;
  status: string;
  underlying: string;
  quoteAsset: string;
  marginToken: string;
  inverse: boolean;
  index: string;
  contractMultiplier: number;
  categories: string[];
  isRwa: boolean;
  rwaType: string | null;
  assetClass: string;
  closingStartTime: string | null;
  closingEndTime: string | null;
  displayName: string | null;
  iconUrl: string | null;
  resolvedIconUrl: string | null;
  defaultIconUrl: string | null;
  iconCustom: boolean;
  description: string | null;
  website: string | null;
  visible: boolean;
  adminNote: string | null;
  updatedAt: string | null;
};

export async function fetchToobitSpotMarkets() {
  return adminFetch("/toobit/admin/markets/spot") as Promise<
    | { ok: true; data: SpotMarketsPayload }
    | { ok: false; error: string }
  >;
}

export async function fetchSpotAssetDetail(baseAsset: string) {
  const id = encodeURIComponent(baseAsset.trim().toUpperCase());
  return adminFetch(`/toobit/admin/spot-assets/${id}`) as Promise<
    | { ok: true; data: SpotAssetDetail }
    | { ok: false; error: string }
  >;
}

export async function updateSpotAsset(
  baseAsset: string,
  body: {
    displayName?: string | null;
    iconUrl?: string | null;
    description?: string | null;
    website?: string | null;
    visible?: boolean;
    adminNote?: string | null;
  },
) {
  const token = await getAdminToken();
  if (!token) return { ok: false as const, error: "Not authenticated" };
  const id = encodeURIComponent(baseAsset.trim().toUpperCase());
  try {
    const res = await fetch(`${BACKEND_URL}/toobit/admin/spot-assets/${id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg =
        data?.message ?? data?.error ?? `Request failed (${res.status})`;
      return { ok: false as const, error: String(msg) };
    }
    return { ok: true as const, data };
  } catch {
    return { ok: false as const, error: "Cannot reach the server" };
  }
}

export async function uploadSpotAssetIcon(baseAsset: string, formData: FormData) {
  const token = await getAdminToken();
  if (!token) return { ok: false as const, error: "Not authenticated" };
  const id = encodeURIComponent(baseAsset.trim().toUpperCase());
  try {
    const res = await fetch(
      `${BACKEND_URL}/toobit/admin/spot-assets/${id}/icon`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
        cache: "no-store",
      },
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg =
        data?.message ?? data?.error ?? `Upload failed (${res.status})`;
      return { ok: false as const, error: String(msg) };
    }
    return { ok: true as const, data };
  } catch {
    return { ok: false as const, error: "Cannot reach the server" };
  }
}

export async function fetchToobitFuturesMarkets() {
  return adminFetch("/toobit/admin/markets/futures") as Promise<
    | { ok: true; data: FuturesMarketsPayload }
    | { ok: false; error: string }
  >;
}

export async function fetchFuturesMarketDetail(symbol: string) {
  const id = encodeURIComponent(symbol.trim().toUpperCase());
  return adminFetch(`/toobit/admin/futures-markets/${id}`) as Promise<
    | { ok: true; data: FuturesMarketDetail }
    | { ok: false; error: string }
  >;
}

export async function updateFuturesMarket(
  symbol: string,
  body: {
    displayName?: string | null;
    iconUrl?: string | null;
    description?: string | null;
    website?: string | null;
    visible?: boolean;
    adminNote?: string | null;
  },
) {
  const token = await getAdminToken();
  if (!token) return { ok: false as const, error: "Not authenticated" };
  const id = encodeURIComponent(symbol.trim().toUpperCase());
  try {
    const res = await fetch(
      `${BACKEND_URL}/toobit/admin/futures-markets/${id}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        cache: "no-store",
      },
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg =
        data?.message ?? data?.error ?? `Request failed (${res.status})`;
      return { ok: false as const, error: String(msg) };
    }
    return { ok: true as const, data };
  } catch {
    return { ok: false as const, error: "Cannot reach the server" };
  }
}

export async function uploadFuturesMarketIcon(
  symbol: string,
  formData: FormData,
) {
  const token = await getAdminToken();
  if (!token) return { ok: false as const, error: "Not authenticated" };
  const id = encodeURIComponent(symbol.trim().toUpperCase());
  try {
    const res = await fetch(
      `${BACKEND_URL}/toobit/admin/futures-markets/${id}/icon`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
        cache: "no-store",
      },
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg =
        data?.message ?? data?.error ?? `Upload failed (${res.status})`;
      return { ok: false as const, error: String(msg) };
    }
    return { ok: true as const, data };
  } catch {
    return { ok: false as const, error: "Cannot reach the server" };
  }
}
