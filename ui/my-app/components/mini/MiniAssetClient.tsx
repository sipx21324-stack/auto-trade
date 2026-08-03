"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import BtcChart from "@/components/BtcChart";
import AutotradePanel from "@/components/AutotradePanel";
import BetPanel from "@/components/BetPanel";
import { api } from "@/lib/api-client";
import type { Account } from "@/lib/types";
import { useEffect, useMemo, useState } from "react";

export default function MiniAssetClient({
  profile,
  accounts,
}: {
  profile: { id: number; name: string; email: string };
  accounts: Account[];
}) {
  const [tab, setTab] = useState<"signal" | "trade">("trade");
  const [liveAccounts, setLiveAccounts] = useState<Account[]>(accounts);

  useEffect(() => {
    setLiveAccounts(accounts);
  }, [accounts]);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const res = await api.get<Account[]>("/accounts");
        if (!cancelled && Array.isArray(res.data)) setLiveAccounts(res.data);
      } catch {
        /* keep last */
      }
    };
    void refresh();
    const id = setInterval(refresh, 4_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  const account = useMemo(
    () => liveAccounts.find((a) => a.isActive) ?? liveAccounts[0] ?? null,
    [liveAccounts],
  );
  const userId = `u:${profile.id}`;

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex items-center gap-3 px-3 py-3">
        <Link
          href="/m"
          className="rounded-full bg-white/5 p-2 text-white/70"
          aria-label="Back"
        >
          <ArrowLeft size={18} />
        </Link>
        <div>
          <p className="text-sm font-semibold">Bitcoin</p>
          <p className="text-[11px] text-white/45">BTC / USDT · Chart & trade</p>
        </div>
      </header>

      <div className="relative h-[42vh] min-h-[240px] w-full border-y border-white/8 bg-black/40">
        <BtcChart timeframe="5" />
      </div>

      <div className="flex gap-2 px-3 pt-3">
        {(["trade", "signal"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${
              tab === k
                ? "bg-[#3dd68c] text-[#0b0d12]"
                : "bg-white/5 text-white/60"
            }`}
          >
            {k}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-3 px-3 py-3 pb-8">
        {tab === "trade" ? (
          <div className="rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10">
            <BetPanel account={account} externalUserId={userId} />
          </div>
        ) : (
          <div className="rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10">
            <AutotradePanel
              userId={userId}
              accountId={account?.id ?? null}
            />
          </div>
        )}
      </div>
    </div>
  );
}
