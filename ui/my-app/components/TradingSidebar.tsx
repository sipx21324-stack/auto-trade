"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import AccountSelector from "./AccountSelector";
import BetPanel from "./BetPanel";
import { api } from "@/lib/api-client";
import type { Account } from "@/lib/types";
import { readStoredTradingAccountId } from "@/lib/trading-account-storage";

export default function TradingSidebar({
  accounts,
  userId,
  onAccountChange,
  demoOnly = false,
}: {
  accounts: Account[];
  userId?: string | null;
  onAccountChange?: (account: Account | null) => void;
  demoOnly?: boolean;
}) {
  /** Live copy — SSR props go stale; poll keeps frozen/balance in sync with admin. */
  const [liveAccounts, setLiveAccounts] = useState<Account[]>(accounts);

  useEffect(() => {
    setLiveAccounts(accounts);
  }, [accounts]);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const res = await api.get<Account[]>("/accounts");
        if (cancelled || !Array.isArray(res.data)) return;
        setLiveAccounts(res.data);
      } catch {
        /* keep last known — never wipe to [] on network blip */
      }
    };
    void refresh();
    const id = setInterval(refresh, 4_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  /** Dashboard is personal: never list other users' accounts (even for staff). */
  const ownAccounts = useMemo(() => {
    const ownerId =
      typeof userId === "string" && userId.startsWith("u:")
        ? Number(userId.slice(2))
        : null;
    let list =
      ownerId == null || Number.isNaN(ownerId)
        ? liveAccounts
        : // Coerce — API/SSR may disagree on number vs string userId.
          liveAccounts.filter((a) => Number(a.userId) === ownerId);
    if (demoOnly) list = list.filter((a) => a.type === "demo");
    return list;
  }, [liveAccounts, userId, demoOnly]);

  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);

  useEffect(() => {
    setSelectedAccount((prev) => {
      // Transient empty poll / filter miss — keep prior selection so BetPanel
      // does not unmount prepare UI (green ready box flicker).
      if (ownAccounts.length === 0) return prev;

      if (prev) {
        const hit = ownAccounts.find((a) => a.id === prev.id);
        if (hit) {
          if (
            hit.balance === prev.balance &&
            hit.frozenBalance === prev.frozenBalance &&
            hit.type === prev.type &&
            hit.isActive === prev.isActive &&
            hit.label === prev.label
          ) {
            return prev;
          }
          return hit;
        }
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
      // Ignore null from selector during transient empty lists.
      if (acc == null) return;
      setSelectedAccount(acc);
      onAccountChange?.(acc);
    },
    [onAccountChange],
  );

  useEffect(() => {
    onAccountChange?.(selectedAccount);
  }, [selectedAccount?.id, selectedAccount?.balance, selectedAccount?.frozenBalance]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-2.5">
      <AccountSelector
        accounts={ownAccounts}
        onAccountChange={handleAccountChange}
        demoOnly={demoOnly}
      />

      <BetPanel account={selectedAccount} externalUserId={userId} compact />
    </div>
  );
}
