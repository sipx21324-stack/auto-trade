"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Eye, EyeOff } from "lucide-react";
import type { Account } from "@/lib/types";
import { fetchOpenBets } from "@/lib/bets";
import { useLivePrice } from "@/lib/useLivePrice";
import { computePositionPnl } from "@/components/TradingTerminal";

type Profile = {
  id: number;
  name: string;
  email: string;
};

export default function MiniHomeClient({
  profile,
  accounts,
}: {
  profile: Profile;
  accounts: Account[];
}) {
  const [hide, setHide] = useState(false);
  const [openCount, setOpenCount] = useState(0);
  const [unrealized, setUnrealized] = useState(0);
  const price = useLivePrice();
  const userId = `u:${profile.id}`;

  const active = useMemo(
    () => accounts.find((a) => a.isActive) ?? accounts[0] ?? null,
    [accounts],
  );

  const balance = accounts.reduce((s, a) => s + Number(a.balance ?? 0), 0);
  const frozen = accounts.reduce((s, a) => s + Number(a.frozenBalance ?? 0), 0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const bets = await fetchOpenBets(userId);
        if (cancelled) return;
        setOpenCount(bets.length);
        const mark = price;
        let u = 0;
        for (const b of bets) {
          u += computePositionPnl(b, mark).usd ?? 0;
        }
        setUnrealized(u);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, price]);

  const fmt = (n: number) =>
    hide
      ? "••••"
      : `$${n.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;

  return (
    <div className="px-4 pb-6 pt-5">
      <header className="mb-6 flex items-start justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/40">
            CELORAX
          </p>
          <p className="mt-1 text-sm text-white/70">Hi, {profile.name}</p>
        </div>
        <button
          type="button"
          onClick={() => setHide((v) => !v)}
          className="rounded-full bg-white/5 p-2 text-white/60"
          aria-label="Toggle balance visibility"
        >
          {hide ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </header>

      <section className="mb-6">
        <p className="text-xs text-white/45">Total balance</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight">{fmt(balance)}</p>
        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-white/45">
          <span>
            Available {fmt(balance)}
            {frozen > 0 ? ` · Frozen ${fmt(frozen)}` : ""}
          </span>
          <span
            className={
              unrealized >= 0 ? "text-[#3dd68c]" : "text-[#f07178]"
            }
          >
            Open PnL {fmt(unrealized)}
          </span>
        </div>
        {active && (
          <p className="mt-1 text-[11px] text-white/35">
            {active.label} · {active.type}
          </p>
        )}
      </section>

      <section className="mb-4">
        <p className="mb-2 text-xs font-medium text-white/50">Assets</p>
        <Link
          href="/m/asset/btc"
          className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-3 py-3.5 ring-1 ring-white/10 transition active:bg-white/[0.07]"
        >
          <div className="grid h-11 w-11 place-items-center rounded-full bg-[#f7931a]/20 text-sm font-bold text-[#f7931a]">
            ₿
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Bitcoin</p>
            <p className="text-[11px] text-white/45">BTC / USDT</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-semibold tabular-nums">
              {price
                ? `$${price.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
                : "—"}
            </p>
            <p className="text-[11px] text-white/40">Tap for chart</p>
          </div>
          <ChevronRight size={16} className="text-white/30" />
        </Link>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-medium text-white/50">Open positions</p>
          <Link href="/m/positions" className="text-[11px] text-[#3dd68c]">
            See all
          </Link>
        </div>
        {openCount === 0 ? (
          <p className="rounded-2xl bg-white/[0.03] px-4 py-6 text-center text-sm text-white/40 ring-1 ring-white/8">
            No open trades. Open BTC to place a bet.
          </p>
        ) : (
          <Link
            href="/m/positions"
            className="flex items-center justify-between rounded-2xl bg-white/[0.04] px-4 py-3.5 ring-1 ring-white/10"
          >
            <span className="text-sm">{openCount} active</span>
            <span
              className={`text-sm font-semibold tabular-nums ${
                unrealized >= 0 ? "text-[#3dd68c]" : "text-[#f07178]"
              }`}
            >
              {fmt(unrealized)}
            </span>
          </Link>
        )}
      </section>

      {active && (
        <Link
          href={`/wallet/${active.id}`}
          className="mt-6 flex w-full items-center justify-center rounded-xl bg-white/10 py-3 text-sm font-semibold text-white"
        >
          Deposit
        </Link>
      )}
    </div>
  );
}
