import "server-only";
import { getUserToken } from "./session";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

export type TransactionKind = "deposit" | "withdrawal";

export type Transaction = {
  id: number;
  kind: TransactionKind;
  amount: number | string;
  currency: string;
  note: string | null;
  accountId: number;
  userId: number;
  createdAt: string;
};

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
  });
}

export async function depositIntoAccount(
  accountId: number,
  amount: number,
  currency = "USDT",
): Promise<Transaction> {
  const res = await authedFetch(`/accounts/${accountId}/deposit`, {
    method: "POST",
    body: JSON.stringify({ amount, currency }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message ?? "Deposit failed");
  }
  return (await res.json()) as Transaction;
}

export async function withdrawFromAccount(
  accountId: number,
  amount: number,
  opts?: {
    currency?: string;
    note?: string;
  },
): Promise<Transaction> {
  const res = await authedFetch(`/accounts/${accountId}/withdraw`, {
    method: "POST",
    body: JSON.stringify({
      amount,
      currency: opts?.currency ?? "USDT",
      ...(opts?.note ? { note: opts.note } : {}),
    }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message ?? "Withdrawal failed");
  }
  return (await res.json()) as Transaction;
}
