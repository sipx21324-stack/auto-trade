"use client";

import { useState, useCallback } from "react";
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
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(
    accounts.find((a) => a.isActive) ?? accounts[0] ?? null,
  );

  const handleAccountChange = useCallback((acc: Account | null) => {
    setSelectedAccount(acc);
  }, []);

  return (
    <>
      <AccountSelector accounts={accounts} onAccountChange={handleAccountChange} />
      <BetPanel account={selectedAccount} externalUserId={userId} />
    </>
  );
}
