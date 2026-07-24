"use server";

import { getUserToken } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

export type DepositNetwork = "trc20" | "bep20" | "erc20";

export type NetworkDepositStatus = {
  network: DepositNetwork;
  label: string;
  address: string | null;
  onChainUsdt: number;
  explorerUrl: string | null;
};

export type DepositStatus = {
  accountBalance: number;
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
    const res = await fetch(
      `${BACKEND_URL}/wallet/accounts/${accountId}/deposit-status`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      },
    );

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
    // Normalize older API shapes that only returned TRC20 fields
    const data: DepositStatus = {
      accountBalance: Number(raw.accountBalance ?? 0),
      networks: Array.isArray(raw.networks)
        ? raw.networks
        : [
            {
              network: "trc20",
              label: "TRC20 (TRON)",
              address: raw.address ?? null,
              onChainUsdt: Number(raw.onChainUsdt ?? 0),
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
