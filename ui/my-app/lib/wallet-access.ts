import "server-only";

import { notFound, redirect } from "next/navigation";
import { getUserToken } from "@/lib/session";
import { getUserAccounts, type Account } from "@/lib/accounts";

/**
 * Resolve the caller's trading wallet account.
 * Prefer active → real → first owned. Never trust client-supplied IDs alone.
 */
export async function resolveWalletAccount(): Promise<Account> {
  const token = await getUserToken();
  if (!token) redirect("/login?next=/wallet");

  const accounts = await getUserAccounts();
  const target =
    accounts.find((a) => a.isActive) ??
    accounts.find((a) => a.type === "real") ??
    accounts[0];

  if (!target) redirect("/dashboard");
  return target;
}

/**
 * Enforce that `accountId` belongs to the signed-in user.
 * Unknown / foreign IDs → 404 (do not leak existence).
 */
export async function requireOwnedWalletAccount(
  accountId: number,
  nextPath = `/wallet/${accountId}`,
): Promise<Account> {
  const token = await getUserToken();
  if (!token) redirect(`/login?next=${encodeURIComponent(nextPath)}`);

  if (!Number.isFinite(accountId) || accountId < 1) notFound();

  const accounts = await getUserAccounts();
  const owned = accounts.find((a) => a.id === accountId);
  if (!owned) notFound();
  return owned;
}
