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
  demoOnly = false,
}: {
  profile: Profile;
  accounts: Account[];
  demoOnly?: boolean;
}) {
  const initialId = useMemo(() => {
    const scoped = demoOnly
      ? accounts.filter((a) => a.type === "demo")
      : accounts;
    const stored = readStoredTradingAccountId(profile.id);
    if (stored != null && scoped.some((a) => a.id === stored)) return stored;
    return scoped.find((a) => a.isActive)?.id ?? scoped[0]?.id ?? null;
  }, [accounts, profile.id, demoOnly]);

  const [accountId, setAccountId] = useState<number | null>(initialId);

  const scopedAccounts = useMemo(
    () => (demoOnly ? accounts.filter((a) => a.type === "demo") : accounts),
    [accounts, demoOnly],
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
      <div className="shrink-0">
        <AccountSelector
          accounts={scopedAccounts}
          onAccountChange={(acc) => setAccountId(acc?.id ?? null)}
          demoOnly={demoOnly}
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
