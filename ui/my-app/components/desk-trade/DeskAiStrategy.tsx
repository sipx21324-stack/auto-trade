"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Flame, Loader2, Sparkles, RefreshCw } from "lucide-react";
import {
  fetchDeskStrategies,
  type DeskStrategyPack,
} from "@/lib/ai";

export type StrategyApplyPayload = {
  side: "long" | "short";
  leverage: number;
  stopLossPct: number;
  takeProfitPct: number;
  name: string;
};

type Props = {
  symbol: string;
  mark: number | null;
  labels: {
    popular: string;
    createNow: string;
    createStrategy: string;
    refresh: string;
    apply: string;
    insight: string;
    policy: string;
    wallet: string;
    deposit: string;
    lowBalance: string;
    loading: string;
  };
  balanceUsdt: number;
  onApply: (s: StrategyApplyPayload) => void;
  onSwitchToTrade: () => void;
};

export default function DeskAiStrategy({
  symbol,
  mark,
  labels,
  balanceUsdt,
  onApply,
  onSwitchToTrade,
}: Props) {
  const [pack, setPack] = useState<DeskStrategyPack | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const data = await fetchDeskStrategies({
        symbol,
        markPrice: mark ?? undefined,
      });
      setPack(data);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { message?: string } } })
        ?.response?.data?.message;
      setErr(typeof msg === "string" ? msg : "AI unavailable");
    } finally {
      setLoading(false);
    }
  }, [symbol, mark]);

  useEffect(() => {
    void load();
  }, [load]);

  function applyStrategy(s: {
    side: "long" | "short";
    leverage: number;
    stopLossPct: number;
    takeProfitPct: number;
    name: string;
  }) {
    if (!agreed) return;
    onApply(s);
    onSwitchToTrade();
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto scroll-thin p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300">
            <Sparkles size={13} className="text-sky-400" />
            CELORAX AI
            {pack?.source === "ai" ? (
              <span className="rounded bg-sky-500/15 px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-sky-300">
                Live
              </span>
            ) : (
              <span className="rounded bg-white/[0.06] px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-zinc-500">
                Templates
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 text-[10px] font-semibold text-zinc-400 transition hover:text-white disabled:opacity-50"
          >
            {loading ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <RefreshCw size={12} />
            )}
            {labels.refresh}
          </button>
        </div>

        {err ? (
          <p className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200/90">
            {err}
          </p>
        ) : null}

        {loading && !pack ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[12px] text-zinc-500">
            <Loader2 size={16} className="animate-spin text-sky-400" />
            {labels.loading}
          </div>
        ) : pack ? (
          <>
            {/* Popular pick */}
            <div className="rounded-xl border border-amber-500/20 bg-gradient-to-br from-amber-500/[0.08] via-[#121216] to-[#0c0c10] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-zinc-200">
                  {labels.popular}
                </span>
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-300">
                  Leaderboard No. 1
                </span>
              </div>
              <p className="text-[14px] font-semibold text-white">
                {pack.popular.name}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {pack.popular.pair} · {pack.popular.leverage}X
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-black/25 px-2.5 py-2">
                  <p className="text-[9px] uppercase tracking-wide text-zinc-500">
                    7D Win Rate
                  </p>
                  <p className="mt-0.5 font-mono text-[13px] font-semibold tabular-nums text-white">
                    {pack.popular.winRate7d.toFixed(2)}%
                  </p>
                </div>
                <div className="rounded-lg bg-black/25 px-2.5 py-2">
                  <p className="text-[9px] uppercase tracking-wide text-zinc-500">
                    7D PNL
                  </p>
                  <p
                    className={`mt-0.5 font-mono text-[13px] font-semibold tabular-nums ${
                      pack.popular.pnl7d >= 0
                        ? "text-brand-400"
                        : "text-loss-500"
                    }`}
                  >
                    {pack.popular.pnl7d >= 0 ? "+" : ""}
                    {pack.popular.pnl7d.toFixed(2)}%
                  </p>
                </div>
              </div>
              {pack.popular.summary ? (
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">
                  {pack.popular.summary}
                </p>
              ) : null}
              <button
                type="button"
                onClick={() =>
                  applyStrategy({
                    side: pack.popular.side,
                    leverage: pack.popular.leverage,
                    stopLossPct: pack.popular.stopLossPct,
                    takeProfitPct: pack.popular.takeProfitPct,
                    name: pack.popular.name,
                  })
                }
                className="mt-3 h-9 w-full rounded-lg bg-white/[0.08] text-[12px] font-semibold text-white transition hover:bg-white/[0.12]"
              >
                {labels.createNow}
              </button>
            </div>

            {/* Strategy list */}
            <ul className="space-y-2.5">
              {pack.strategies.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() =>
                      applyStrategy({
                        side: s.side,
                        leverage: s.leverage,
                        stopLossPct: s.stopLossPct,
                        takeProfitPct: s.takeProfitPct,
                        name: s.name,
                      })
                    }
                    className="w-full rounded-xl border border-white/[0.06] bg-[#111114] p-3 text-start transition hover:border-sky-500/30 hover:bg-[#141418]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[12px] font-semibold text-white">
                        {s.name}
                      </p>
                      <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[10px] tabular-nums text-orange-300/90">
                        <Flame size={11} />
                        {s.heat}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                      {s.blurb}
                    </p>
                    <p className="mt-2 text-[10px] font-medium uppercase tracking-wide text-zinc-500">
                      {s.side} · {s.leverage}x · SL {s.stopLossPct}% · TP{" "}
                      {s.takeProfitPct}% · {labels.apply}
                    </p>
                  </button>
                </li>
              ))}
            </ul>

            {pack.insight ? (
              <p className="rounded-lg border border-sky-500/15 bg-sky-500/[0.06] px-2.5 py-2 text-[11px] leading-relaxed text-sky-100/80">
                <span className="font-semibold text-sky-300">
                  {labels.insight}:{" "}
                </span>
                {pack.insight}
              </p>
            ) : null}
          </>
        ) : null}
      </div>

      <div className="shrink-0 space-y-2 border-t border-white/[0.06] p-3">
        <button
          type="button"
          disabled={!agreed || !pack}
          onClick={() => {
            if (!pack) return;
            applyStrategy({
              side: pack.popular.side,
              leverage: pack.popular.leverage,
              stopLossPct: pack.popular.stopLossPct,
              takeProfitPct: pack.popular.takeProfitPct,
              name: pack.popular.name,
            });
          }}
          className="h-11 w-full rounded-xl bg-sky-500 text-[13px] font-bold text-white transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {labels.createStrategy}
        </button>
        <label className="flex items-start gap-2 text-[10px] leading-snug text-zinc-500">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 accent-sky-500"
          />
          <span>{labels.policy}</span>
        </label>

        <div className="rounded-xl border border-white/[0.06] bg-[#0a0a0c] p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-zinc-300">
              {labels.wallet}
            </span>
            <span className="text-[10px] font-medium text-zinc-500">USDT</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <Link
              href="/funding"
              className="inline-flex h-8 items-center justify-center rounded-lg bg-white/[0.06] text-[11px] font-semibold text-zinc-200 transition hover:bg-white/[0.1]"
            >
              {labels.deposit}
            </Link>
            <Link
              href="/wallet"
              className="inline-flex h-8 items-center justify-center rounded-lg bg-white/[0.06] text-[11px] font-semibold text-zinc-200 transition hover:bg-white/[0.1]"
            >
              Buy Crypto
            </Link>
          </div>
          {balanceUsdt < 1 ? (
            <p className="mt-2 rounded-lg bg-sky-500/10 px-2 py-1.5 text-[10px] leading-snug text-sky-200/90">
              {labels.lowBalance}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
