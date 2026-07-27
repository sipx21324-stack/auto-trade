"use client";

import { useMemo, useState } from "react";
import AccountSelector from "@/components/AccountSelector";
import TradingTerminal from "@/components/TradingTerminal";
import type { Account } from "@/lib/types";
import {
  readStoredTradingAccountId,
} from "@/lib/trading-account-storage";

type Profile = {
  id: number;
  role?: { name: string; slug: string } | null;
};

/**
 * Positions desk: account switcher scopes the terminal to demo vs real.
 */
export default function PositionsDesk({
  profile,
  accounts,
}: {
  profile: Profile;
  accounts: Account[];
}) {
  const initialId = useMemo(() => {
    const stored = readStoredTradingAccountId(profile.id);
    if (stored != null && accounts.some((a) => a.id === stored)) return stored;
    return accounts.find((a) => a.isActive)?.id ?? accounts[0]?.id ?? null;
  }, [accounts, profile.id]);

  const [accountId, setAccountId] = useState<number | null>(initialId);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
      <div className="shrink-0">
        <AccountSelector
          accounts={accounts}
          onAccountChange={(acc) => setAccountId(acc?.id ?? null)}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface">
        <TradingTerminal
          profile={profile}
          accountId={accountId}
          compact
        />
      </div>
    </div>
  );
}
