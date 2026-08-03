import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getUserToken } from "@/lib/session";
import { isFuturesDeskAccount } from "@/lib/account-types";
import { getUserAccounts } from "@/lib/accounts";
import FuturesDesk from "./futures-desk";
import type { ProfileUser } from "@/lib/types";

export const metadata: Metadata = {
  title: "Futures — CELORAX",
  description:
    "USDT-M perpetual futures desk — chart, order book, and long/short.",
};

const BACKEND_URL =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:5000";

async function getProfile(): Promise<ProfileUser | null> {
  const token = await getUserToken();
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND_URL}/auth/profile`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as ProfileUser;
  } catch {
    return null;
  }
}

function normalizeSymbol(raw: unknown): string {
  const s = String(raw ?? "")
    .trim()
    .toUpperCase();
  if (!s) return "BTC-SWAP-USDT";
  if (s.includes("-SWAP-")) return s;
  if (/^[A-Z0-9]+USDT$/.test(s)) return `${s.replace(/USDT$/, "")}-SWAP-USDT`;
  if (/^[A-Z0-9]+\/USDT$/.test(s)) return `${s.split("/")[0]}-SWAP-USDT`;
  return s.endsWith("-USDT") ? s : `${s}-SWAP-USDT`;
}

export default async function FuturesPage({
  searchParams,
}: {
  searchParams: Promise<{ symbol?: string; accountId?: string }>;
}) {
  const user = await getProfile();
  const sp = await searchParams;
  const symbol = normalizeSymbol(sp.symbol);
  const accountIdRaw = Number(sp.accountId);
  const initialAccountId =
    Number.isFinite(accountIdRaw) && accountIdRaw > 0 ? accountIdRaw : null;

  if (!user) {
    const next =
      initialAccountId != null
        ? `/futures?symbol=${symbol}&accountId=${initialAccountId}`
        : `/futures?symbol=${symbol}`;
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }

  // Touch /funding/mine so backend can provision missing prop desks
  // (capital account) before we load the trading account list.
  try {
    const token = await getUserToken();
    if (token) {
      await fetch(`${BACKEND_URL}/funding/mine`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
    }
  } catch {
    /* non-fatal */
  }

  const accounts = (await getUserAccounts()).filter(
    (a) => a.userId === user.id && isFuturesDeskAccount(a.type),
  );

  return (
    <main className="flex h-[calc(100dvh-3.5rem)] min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#09090b]">
      <Suspense
        fallback={<div className="h-full min-h-0 w-full bg-[#09090b]" />}
      >
        <FuturesDesk
          accounts={accounts}
          initialSymbol={symbol}
          initialAccountId={initialAccountId}
          variant="futures"
        />
      </Suspense>
    </main>
  );
}
