"use client";

import { useState } from "react";
import Link from "next/link";
import type { Lang } from "@/lib/i18n/register";
import DeskAiStrategy, {
  type StrategyApplyPayload,
} from "./DeskAiStrategy";

const MARGIN_PCTS = [0, 25, 50, 75, 100] as const;
const LEVERAGE_PRESETS = [5, 10, 20, 25, 50] as const;

type Props = {
  baseAsset: string;
  balanceUsdt: number;
  side: "long" | "short";
  setSide: (s: "long" | "short") => void;
  leverage: number;
  setLeverage: (n: number) => void;
  sizeMode: "margin" | "qty";
  switchSizeMode: (m: "margin" | "qty") => void;
  marginStr: string;
  setMarginStr: (v: string) => void;
  qtyStr: string;
  setQtyStr: (v: string) => void;
  setMarginPct: (pct: number) => void;
  margin: number;
  qty: number;
  notional: number;
  mid: number;
  ticketLiq: number | null;
  slStr: string;
  setSlStr: (v: string) => void;
  tpStr: string;
  setTpStr: (v: string) => void;
  applyTicketTpslPct: (pct: number) => void;
  sanitizeDecimal: (raw: string) => string;
  formatPriceInput: (n: number) => string;
  priceFromOffset: (
    mid: number,
    side: "long" | "short",
    kind: "sl" | "tp",
    pct: number,
  ) => number | null;
  clampLeverage: (n: number) => number;
  err: string | null;
  ok: string | null;
  busy: boolean;
  canSubmit: boolean;
  accountTradingLocked: boolean;
  accountId: number | null;
  onOpen: () => void;
  onOpenSide: (side: "long" | "short") => void;
  futuresSymbol: string;
  mark: number | null;
  lang?: Lang;
  onStrategyArmed?: () => void;
  fmtQty: (n: number, max?: number) => string;
  fmtPrice: (n: number) => string;
  labels: Record<string, string>;
};

export default function DeskTradePanel(props: Props) {
  const {
    baseAsset,
    balanceUsdt,
    side,
    setSide,
    leverage,
    setLeverage,
    sizeMode,
    switchSizeMode,
    marginStr,
    setMarginStr,
    qtyStr,
    setQtyStr,
    setMarginPct,
    margin,
    qty,
    notional,
    mid,
    ticketLiq,
    slStr,
    setSlStr,
    tpStr,
    setTpStr,
    applyTicketTpslPct,
    sanitizeDecimal,
    formatPriceInput,
    priceFromOffset,
    clampLeverage,
    err,
    ok,
    busy,
    canSubmit,
    accountTradingLocked,
    accountId,
    onOpenSide,
    futuresSymbol,
    mark,
    lang,
    onStrategyArmed,
    fmtQty,
    fmtPrice,
    labels,
  } = props;

  const [tab, setTab] = useState<"trade" | "ai">("trade");
  const [tpslOn, setTpslOn] = useState(true);
  const marginPct =
    balanceUsdt > 0 ? Math.min(100, (margin / balanceUsdt) * 100) : 0;

  function onApplyStrategy(s: StrategyApplyPayload) {
    setSide(s.side);
    setLeverage(clampLeverage(s.leverage));
    setTpslOn(true);
    if (mid > 0) {
      const sl = priceFromOffset(mid, s.side, "sl", s.stopLossPct);
      const tp = priceFromOffset(mid, s.side, "tp", s.takeProfitPct);
      setSlStr(sl != null ? formatPriceInput(sl) : "");
      setTpStr(tp != null ? formatPriceInput(tp) : "");
    }
  }

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#0c0c0e]">
      {/* Tabs: Trade | AI Strategy */}
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-white/[0.06] bg-[#0a0a0c] px-2">
        <button
          type="button"
          onClick={() => setTab("trade")}
          className={`relative h-full px-2.5 text-[11px] font-semibold transition ${
            tab === "trade" ? "text-white" : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          {labels.tradeTab}
          {tab === "trade" ? (
            <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-white" />
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => setTab("ai")}
          className={`relative inline-flex h-full items-center gap-1.5 px-2.5 text-[11px] font-semibold transition ${
            tab === "ai" ? "text-white" : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          {labels.aiTab}
          <span className="rounded bg-sky-500 px-1 py-px text-[8px] font-bold uppercase tracking-wide text-white">
            NEW
          </span>
          {tab === "ai" ? (
            <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-sky-500" />
          ) : null}
        </button>
      </div>

      {tab === "ai" ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <DeskAiStrategy
            symbol={futuresSymbol}
            mark={mark}
            accountId={accountId}
            balanceUsdt={balanceUsdt}
            lang={lang}
            onApply={onApplyStrategy}
            onSwitchToTrade={() => setTab("trade")}
            onArmed={() => onStrategyArmed?.()}
            labels={{
              popular: labels.aiPopular,
              createNow: labels.aiCreateNow,
              createStrategy: labels.aiCreateStrategy,
              refresh: labels.aiRefresh,
              apply: labels.aiApply,
              insight: labels.aiInsight,
              policy: labels.aiPolicy,
              wallet: labels.wallet,
              deposit: labels.deposit,
              lowBalance: labels.lowBalance,
              loading: labels.aiLoading,
            }}
          />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto scroll-thin p-3">
            {/* Open / Close mode — open only for now */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.04] p-0.5">
              <button
                type="button"
                className="h-8 rounded-md bg-brand-500/20 text-[12px] font-bold text-brand-400 ring-1 ring-brand-500/30"
              >
                {labels.openMode}
              </button>
              <button
                type="button"
                disabled
                className="h-8 rounded-md text-[12px] font-semibold text-zinc-600"
                title="Coming soon"
              >
                {labels.closeMode}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="inline-flex h-7 items-center rounded-md border border-white/[0.08] bg-[#111114] px-2 text-[11px] font-semibold text-zinc-300">
                Isolated
              </span>
              <div className="inline-flex h-7 items-center gap-1 rounded-md border border-white/[0.08] bg-[#111114] px-1.5">
                <input
                  inputMode="numeric"
                  value={leverage}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^0-9]/g, "");
                    setLeverage(raw ? clampLeverage(Number(raw)) : 1);
                  }}
                  className="w-8 bg-transparent text-center font-mono text-[12px] font-bold tabular-nums text-white outline-none"
                />
                <span className="text-[10px] font-bold text-zinc-500">X</span>
              </div>
              <div className="ms-auto flex gap-0.5">
                {LEVERAGE_PRESETS.map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setLeverage(lv)}
                    className={`h-7 rounded-md px-1.5 text-[10px] font-semibold tabular-nums transition ${
                      leverage === lv
                        ? "bg-white/[0.1] text-white"
                        : "text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    {lv}x
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-3 border-b border-white/[0.06] pb-1">
              <span className="relative pb-1 text-[12px] font-semibold text-white">
                {labels.market}
                <span className="absolute inset-x-0 -bottom-1 h-[2px] rounded-full bg-white" />
              </span>
              <span className="pb-1 text-[12px] font-medium text-zinc-600">
                Limit
              </span>
            </div>

            {accountTradingLocked ? (
              <p className="rounded-md border border-loss-500/30 bg-loss-500/10 px-3 py-2 text-[12px] text-loss-400">
                {labels.accountFailed}
              </p>
            ) : null}

            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-500">
                {labels.available}{" "}
                <span className="font-mono tabular-nums text-zinc-300">
                  {fmtQty(balanceUsdt, 4)} USDT
                </span>
              </span>
              <Link
                href="/funding"
                className="text-[11px] font-semibold text-sky-400 hover:underline"
              >
                {labels.deposit}
              </Link>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <div className="inline-flex rounded-md border border-white/[0.08] p-0.5">
                  <button
                    type="button"
                    onClick={() => switchSizeMode("margin")}
                    className={`h-6 rounded px-2 text-[10px] font-semibold uppercase ${
                      sizeMode === "margin"
                        ? "bg-white/[0.1] text-white"
                        : "text-zinc-500"
                    }`}
                  >
                    {labels.sizeMargin}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchSizeMode("qty")}
                    className={`h-6 rounded px-2 text-[10px] font-semibold uppercase ${
                      sizeMode === "qty"
                        ? "bg-white/[0.1] text-white"
                        : "text-zinc-500"
                    }`}
                  >
                    {labels.sizeQty}
                  </button>
                </div>
                <span className="text-[10px] uppercase tracking-wide text-zinc-600">
                  {sizeMode === "margin" ? "USDT" : baseAsset}
                </span>
              </div>

              <div className="rounded-lg border border-white/[0.08] bg-[#09090b] px-3 py-2.5 focus-within:border-sky-500/35">
                <p className="text-[10px] uppercase tracking-wide text-zinc-600">
                  {sizeMode === "margin" ? labels.margin : labels.qty}
                </p>
                {sizeMode === "margin" ? (
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={marginStr}
                    onChange={(e) => {
                      const cleaned = sanitizeDecimal(e.target.value);
                      setMarginStr(cleaned);
                      const m = Number(cleaned) || 0;
                      if (mid > 0 && leverage > 0) {
                        const q = (m * leverage) / mid;
                        setQtyStr(q > 0 ? String(Number(q.toFixed(6))) : "");
                      } else setQtyStr("");
                    }}
                    placeholder="0.00"
                    className="mt-1 w-full bg-transparent text-[22px] font-semibold tabular-nums text-white outline-none placeholder:text-zinc-700"
                  />
                ) : (
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={qtyStr}
                    onChange={(e) => {
                      const cleaned = sanitizeDecimal(e.target.value);
                      setQtyStr(cleaned);
                      const q = Number(cleaned) || 0;
                      if (mid > 0 && leverage > 0) {
                        const m = (q * mid) / leverage;
                        setMarginStr(m > 0 ? String(Number(m.toFixed(2))) : "");
                      } else setMarginStr("");
                    }}
                    placeholder="0.0000"
                    className="mt-1 w-full bg-transparent text-[22px] font-semibold tabular-nums text-white outline-none placeholder:text-zinc-700"
                  />
                )}
              </div>

              {/* % slider dots */}
              <div className="mt-3 px-0.5">
                <div className="relative h-1.5 rounded-full bg-white/[0.08]">
                  <div
                    className="absolute inset-y-0 start-0 rounded-full bg-sky-500/70"
                    style={{ width: `${marginPct}%` }}
                  />
                </div>
                <div className="mt-2 grid grid-cols-5 gap-1">
                  {MARGIN_PCTS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setMarginPct(pct === 0 ? 0 : pct)}
                      className={`h-7 rounded-md text-[11px] font-semibold tabular-nums transition ${
                        Math.abs(marginPct - pct) < 3
                          ? "bg-white/[0.1] text-white"
                          : "bg-white/[0.03] text-zinc-500 hover:text-zinc-300"
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-zinc-500">
              <span>
                Buy{" "}
                <span className="font-mono text-zinc-300">
                  {fmtQty(notional, 2)} USDT
                </span>
              </span>
              <span className="text-end">
                Sell{" "}
                <span className="font-mono text-zinc-300">
                  {fmtQty(notional, 2)} USDT
                </span>
              </span>
              <span>
                Max Long{" "}
                <span className="font-mono text-zinc-300">
                  {fmtQty(balanceUsdt * leverage, 4)} USDT
                </span>
              </span>
              <span className="text-end">
                Max Short{" "}
                <span className="font-mono text-zinc-300">
                  {fmtQty(balanceUsdt * leverage, 4)} USDT
                </span>
              </span>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-zinc-400">
              <input
                type="checkbox"
                checked={tpslOn}
                onChange={(e) => {
                  setTpslOn(e.target.checked);
                  if (!e.target.checked) {
                    setSlStr("");
                    setTpStr("");
                  }
                }}
                className="accent-sky-500"
              />
              TP/SL
            </label>

            {tpslOn ? (
              <div className="rounded-lg border border-white/[0.07] bg-[#09090b]/80 p-2.5">
                <div className="mb-2 flex gap-1">
                  {[1, 2, 5].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      disabled={!(mid > 0)}
                      onClick={() => applyTicketTpslPct(pct)}
                      className="h-5 rounded-sm bg-white/[0.04] px-1.5 text-[10px] font-semibold text-zinc-400 hover:text-zinc-200 disabled:opacity-40"
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-1 block text-[10px] text-loss-500/80">
                      {labels.stopLoss}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={slStr}
                      onChange={(e) => setSlStr(sanitizeDecimal(e.target.value))}
                      placeholder={
                        mid > 0
                          ? formatPriceInput(
                              priceFromOffset(mid, side, "sl", 1) ?? 0,
                            )
                          : "0.00"
                      }
                      className="h-9 w-full rounded-md border border-white/[0.08] bg-[#111114] px-2 font-mono text-[13px] text-white outline-none focus:border-loss-500/40"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[10px] text-brand-400/80">
                      {labels.takeProfit}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={tpStr}
                      onChange={(e) => setTpStr(sanitizeDecimal(e.target.value))}
                      placeholder={
                        mid > 0
                          ? formatPriceInput(
                              priceFromOffset(mid, side, "tp", 1) ?? 0,
                            )
                          : "0.00"
                      }
                      className="h-9 w-full rounded-md border border-white/[0.08] bg-[#111114] px-2 font-mono text-[13px] text-white outline-none focus:border-brand-500/40"
                    />
                  </label>
                </div>
              </div>
            ) : null}

            <dl className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <dt className="text-zinc-500">{labels.estPrice}</dt>
                <dd className="font-mono text-zinc-200">{fmtPrice(mid)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">{labels.estLiq}</dt>
                <dd className="font-mono text-amber-400/90">
                  {ticketLiq != null ? fmtPrice(ticketLiq) : "—"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">{labels.qty}</dt>
                <dd className="font-mono text-zinc-200">
                  {fmtQty(qty, 6)} {baseAsset}
                </dd>
              </div>
            </dl>

            {err ? (
              <p className="text-[11px] text-loss-500" role="alert">
                {err}
              </p>
            ) : null}
            {ok ? (
              <p className="text-[11px] text-brand-400" role="status">
                {ok}
              </p>
            ) : null}

            {/* Dual Open Long / Open Short */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={!canSubmit || busy}
                onClick={() => {
                  setSide("long");
                  void onOpenSide("long");
                }}
                className="flex h-12 flex-col items-center justify-center rounded-xl bg-brand-500 text-[#09090b] transition hover:bg-brand-400 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <span className="text-[13px] font-bold">
                  {busy && side === "long"
                    ? labels.submitting
                    : labels.openLongBtn}
                </span>
                <span className="text-[10px] font-medium opacity-80">
                  {labels.marginShort} {fmtQty(margin, 2)} USDT
                </span>
              </button>
              <button
                type="button"
                disabled={!canSubmit || busy}
                onClick={() => {
                  setSide("short");
                  void onOpenSide("short");
                }}
                className="flex h-12 flex-col items-center justify-center rounded-xl bg-loss-500 text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <span className="text-[13px] font-bold">
                  {busy && side === "short"
                    ? labels.submitting
                    : labels.openShortBtn}
                </span>
                <span className="text-[10px] font-medium opacity-80">
                  {labels.marginShort} {fmtQty(margin, 2)} USDT
                </span>
              </button>
            </div>
          </div>

          <div className="shrink-0 border-t border-white/[0.06] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-zinc-300">
                {labels.wallet}
              </span>
              <span className="text-[10px] text-zinc-500">USDT</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Link
                href="/funding"
                className="inline-flex h-8 items-center justify-center rounded-lg bg-white/[0.06] text-[11px] font-semibold text-zinc-200 hover:bg-white/[0.1]"
              >
                {labels.deposit}
              </Link>
              <Link
                href="/wallet"
                className="inline-flex h-8 items-center justify-center rounded-lg bg-white/[0.06] text-[11px] font-semibold text-zinc-200 hover:bg-white/[0.1]"
              >
                Buy Crypto
              </Link>
            </div>
            {balanceUsdt < 1 ? (
              <p className="mt-2 rounded-lg bg-sky-500/10 px-2 py-1.5 text-[10px] text-sky-200/90">
                {labels.lowBalance}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
