"use server";

import { getUserToken } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

export type DepositNetwork =
  | "trc20"
  | "bep20"
  | "erc20"
  | "polygon"
  | "arbitrum"
  | "base"
  | "solana";
export type DepositAsset = "USDT" | "ETH" | "BTC" | "GOLD" | "SOL";

export type NetworkDepositStatus = {
  network: DepositNetwork;
  label: string;
  address: string | null;
  onChainUsdt: number;
  onChainAssets?: Partial<Record<DepositAsset, number>>;
  assets?: DepositAsset[];
  explorerUrl: string | null;
};

export type DepositStatus = {
  accountBalance: number;
  balanceEur: number;
  balanceGbp: number;
  balanceEth?: number;
  balanceBtc?: number;
  balanceGold?: number;
  spotHoldings: Array<{ asset: string; amount: number }>;
  networks: NetworkDepositStatus[];
  /** Legacy TRC20 fields */
  address: string | null;
  onChainUsdt: number;
  onChainTrx: number;
};

export async function fetchDepositStatus(
  accountId: number,
): Promise<{ data?: DepositStatus; error?: string }> {
  const token = await getUserToken();
  if (!token) {
    return { error: "Session expired or not signed in. Please log in again." };
  }

  try {
    const [res, holdRes] = await Promise.all([
      fetch(`${BACKEND_URL}/wallet/accounts/${accountId}/deposit-status`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
      fetch(`${BACKEND_URL}/spot/holdings/${accountId}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    ]);

    if (res.status === 401) {
      return { error: "Session expired or not signed in. Please log in again." };
    }
    if (res.status === 403) {
      return { error: "You do not own this account." };
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      return { error: body?.message ?? "Failed to load deposit status" };
    }

    const raw = await res.json();
    let spotHoldings: Array<{ asset: string; amount: number }> = [];
    if (holdRes.ok) {
      const holds = (await holdRes.json()) as Array<{
        asset?: string;
        amount?: number;
      }>;
      if (Array.isArray(holds)) {
        spotHoldings = holds.map((h) => ({
          asset: String(h.asset ?? "").toUpperCase(),
          amount: Number(h.amount ?? 0) || 0,
        }));
      }
    }

    const data: DepositStatus = {
      accountBalance: Number(raw.accountBalance ?? 0),
      balanceEur: Number(raw.balanceEur ?? 0),
      balanceGbp: Number(raw.balanceGbp ?? 0),
      balanceEth: Number(raw.balanceEth ?? 0),
      balanceBtc: Number(raw.balanceBtc ?? 0),
      balanceGold: Number(raw.balanceGold ?? 0),
      spotHoldings,
      networks: Array.isArray(raw.networks)
        ? raw.networks.map(
            (n: NetworkDepositStatus & Record<string, unknown>) => ({
              network: n.network,
              label: n.label,
              address: n.address ?? null,
              onChainUsdt: Number(n.onChainUsdt ?? 0),
              onChainAssets: (n.onChainAssets ?? {}) as Partial<
                Record<DepositAsset, number>
              >,
              assets: (n.assets ?? ["USDT"]) as DepositAsset[],
              explorerUrl: n.explorerUrl ?? null,
            }),
          )
        : [
            {
              network: "trc20" as const,
              label: "TRC20 (TRON)",
              address: raw.address ?? null,
              onChainUsdt: Number(raw.onChainUsdt ?? 0),
              onChainAssets: { USDT: Number(raw.onChainUsdt ?? 0) },
              assets: ["USDT"] as DepositAsset[],
              explorerUrl: raw.address
                ? `https://tronscan.org/#/address/${raw.address}`
                : null,
            },
          ],
      address: raw.address ?? null,
      onChainUsdt: Number(raw.onChainUsdt ?? 0),
      onChainTrx: Number(raw.onChainTrx ?? 0),
    };
    return { data };
  } catch {
    return { error: "Cannot reach the server. Please try again." };
  }
}
