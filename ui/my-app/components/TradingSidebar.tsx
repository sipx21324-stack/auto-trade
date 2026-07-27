"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import AccountSelector from "./AccountSelector";
import BetPanel from "./BetPanel";
import type { Account } from "@/lib/types";
import { readStoredTradingAccountId } from "@/lib/trading-account-storage";

export default function TradingSidebar({
  accounts,
  userId,
  onAccountChange,
}: {
  accounts: Account[];
  userId?: string | null;
  onAccountChange?: (account: Account | null) => void;
}) {
  /** Dashboard is personal: never list other users' accounts (even for staff). */
  const ownAccounts = useMemo(() => {
    const ownerId =
      typeof userId === "string" && userId.startsWith("u:")
        ? Number(userId.slice(2))
        : null;
    if (ownerId == null || Number.isNaN(ownerId)) return accounts;
    return accounts.filter((a) => a.userId === ownerId);
  }, [accounts, userId]);

  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);

  useEffect(() => {
    setSelectedAccount((prev) => {
      if (prev && ownAccounts.some((a) => a.id === prev.id)) {
        return ownAccounts.find((a) => a.id === prev.id) ?? prev;
      }
      const ownerKey =
        typeof userId === "string" && userId.startsWith("u:")
          ? Number(userId.slice(2))
          : ownAccounts[0]?.userId;
      const stored = readStoredTradingAccountId(ownerKey);
      if (stored != null) {
        const hit = ownAccounts.find((a) => a.id === stored);
        if (hit) return hit;
      }
      return ownAccounts.find((a) => a.isActive) ?? ownAccounts[0] ?? null;
    });
  }, [ownAccounts, userId]);

  const handleAccountChange = useCallback(
    (acc: Account | null) => {
      setSelectedAccount(acc);
      onAccountChange?.(acc);
    },
    [onAccountChange],
  );

  useEffect(() => {
    onAccountChange?.(selectedAccount);
  }, [selectedAccount?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-2.5">
      <AccountSelector
        accounts={ownAccounts}
        onAccountChange={handleAccountChange}
      />

      <BetPanel account={selectedAccount} externalUserId={userId} compact />
    </div>
  );
}
