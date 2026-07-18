"use server";

import { getUserToken } from "@/lib/session";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

export type DepositStatus = {
  address: string | null;
  onChainUsdt: number;
  onChainTrx: number;
  accountBalance: number;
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

    const data = (await res.json()) as DepositStatus;
    return { data };
  } catch {
    return { error: "Cannot reach the server. Please try again." };
  }
}
