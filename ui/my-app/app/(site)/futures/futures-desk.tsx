"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import PracticeBrokerDesk from "../practice/practice-broker-client";
import type { Account } from "@/lib/types";

function normalizeFuturesSymbol(raw?: string | null) {
  const s = (raw ?? "").trim().toUpperCase();
  if (!s) return "BTC-SWAP-USDT";
  if (s.includes("-SWAP-")) return s;
  if (/^[A-Z0-9]+USDT$/.test(s)) {
    return `${s.replace(/USDT$/, "")}-SWAP-USDT`;
  }
  if (/^[A-Z0-9]+\/USDT$/.test(s)) {
    return `${s.split("/")[0]}-SWAP-USDT`;
  }
  return s.endsWith("-USDT") ? s : `${s}-SWAP-USDT`;
}

export default function FuturesDesk({
  accounts,
  initialSymbol,
  initialAccountId = null,
  variant = "futures",
}: {
  accounts: Account[];
  initialSymbol: string;
  initialAccountId?: number | null;
  variant?: "practice" | "futures";
}) {
  const searchParams = useSearchParams();
  const symbol = useMemo(
    () =>
      normalizeFuturesSymbol(
        searchParams.get("symbol") || initialSymbol,
      ),
    [searchParams, initialSymbol],
  );
  const accountKey =
    searchParams.get("accountId") ||
    (initialAccountId != null ? String(initialAccountId) : "");

  return (
    <PracticeBrokerDesk
      key={`${symbol}:${accountKey}`}
      accounts={accounts}
      symbol={symbol}
      variant={variant}
    />
  );
}
