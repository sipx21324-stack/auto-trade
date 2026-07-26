"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import AccountSelector from "./AccountSelector";
import BetPanel from "./BetPanel";
import type { Account } from "@/lib/types";

export default function TradingSidebar({
  accounts,
  userId,
}: {
  accounts: Account[];
  userId?: string | null;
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
      return ownAccounts.find((a) => a.isActive) ?? ownAccounts[0] ?? null;
    });
  }, [ownAccounts]);

  const handleAccountChange = useCallback((acc: Account | null) => {
    setSelectedAccount(acc);
  }, []);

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
