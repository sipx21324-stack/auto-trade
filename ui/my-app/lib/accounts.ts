import "server-only";
import { getUserToken } from "./session";
import type { Account, AccountType } from "./types";

const BACKEND_URL =
  process.env.BACKEND_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

export type { Account, AccountType };

export type CreateAccountInput = {
  label: string;
  type?: AccountType;
  balance?: number;
  currency?: string;
};

/**
 * Server-side helper that calls the backend /accounts endpoint with the
 * current user's JWT. The token never reaches the client.
 */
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

export async function getUserAccounts(): Promise<Account[]> {
  try {
    const res = await authedFetch("/accounts");
    if (!res.ok) return [];
    return (await res.json()) as Account[];
  } catch {
    return [];
  }
}

export async function createUserAccount(
  input: CreateAccountInput,
): Promise<Account> {
  const res = await authedFetch("/accounts", {
    method: "POST",
    body: JSON.stringify({
      label: input.label,
      type: input.type ?? "demo",
      balance: input.balance ?? 0,
      currency: input.currency ?? "USDT",
    }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message ?? "Failed to create account");
  }
  return (await res.json()) as Account;
}
