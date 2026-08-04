"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import PracticeBrokerDesk from "../practice/practice-broker-client";
import { normalizeFuturesSymbol } from "@/lib/futures-symbol";
import type { Account } from "@/lib/types";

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
