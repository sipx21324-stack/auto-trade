"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  getToobitFuturesBalance,
  getToobitFuturesPositions,
  getToobitSpotBalance,
  previewTransferToToobit,
  toobitBtcOrder,
  toobitFuturesClose,
  toobitFuturesOrder,
  topupAccountBnb,
  transferToToobit,
  transferToobitInternal,
  type ToobitPreview,
} from "./actions";

type Props = { accountId: number };

type FuturesBal = {
  available: number;
  balance: number;
  positionMargin: number;
  unrealizedPnl: number;
};

type FuturesPos = {
  symbol: string;
  side: string;
  position: number;
  available: number;
  leverage: number;
  avgPrice: number;
  markPrice: number;
  positionValue: number;
  unrealizedPnL: number;
  profitRate: number;
  margin: number;
  liquidationPrice: number;
  marginType: string;
};

const LEVERAGE_PRESETS = [1, 5, 10, 20, 25, 50, 75, 100] as const;

export function ToobitOpsPanel({ accountId }: Props) {
  const [pending, startTransition] = useTransition();
  const [preview, setPreview] = useState<ToobitPreview | null>(null);
  const [spotUsdt, setSpotUsdt] = useState<number | null>(null);
  const [futBal, setFutBal] = useState<FuturesBal | null>(null);
  const [positions, setPositions] = useState<FuturesPos[]>([]);
  const [amount, setAmount] = useState("2");
  const [internalAmt, setInternalAmt] = useState("2");
  const [marginUsdt, setMarginUsdt] = useState("5");
  const [leverage, setLeverage] = useState(10);
  const [side, setSide] = useState<"long" | "short">("long");
  const [buyUsdt, setBuyUsdt] = useState("10");
  const [sellBtc, setSellBtc] = useState("0.0001");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<string | null>(null);

  const notional = useMemo(() => {
    const m = Number(marginUsdt);
    if (!(m > 0)) return 0;
    return m * leverage;
  }, [marginUsdt, leverage]);

  function refresh() {
    startTransition(async () => {
      setErr(null);
      const [p, s, f, pos] = await Promise.all([
        previewTransferToToobit(accountId, "bep20"),
        getToobitSpotBalance(),
        getToobitFuturesBalance(),
        getToobitFuturesPositions(),
      ]);
      if (!p.ok) {
        setErr(p.error);
        return;
      }
      setPreview(p.data as ToobitPreview);
      if (s.ok) {
        const usable = Number((s.data as { usable?: number })?.usable ?? 0);
        setSpotUsdt(usable);
      }
      if (f.ok) {
        setFutBal(f.data as FuturesBal);
      }
      if (pos.ok) {
        setPositions(
          Array.isArray(pos.data) ? (pos.data as FuturesPos[]) : [],
        );
      }
    });
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId]);

  function onTransfer() {
    const n = Number(amount);
    if (!(n > 0)) {
      setErr("Enter a positive USDT amount");
      return;
    }
    if (
      !confirm(
        `Send ${n} USDT BEP20 (BSC) from this account HD wallet to Toobit deposit address?\n\nThis is a real on-chain transfer.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      setErr(null);
      setMsg(null);
      const res = await transferToToobit({
        accountId,
        network: "bep20",
        amount: n,
      });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      const data = res.data as {
        txId?: string;
        explorerTx?: string;
        toobit?: { address?: string; chainType?: string };
        gasTopup?: {
          toppedUp?: boolean;
          topup?: { explorerTx?: string; amount?: number };
        };
      };
      setLastTx(data.explorerTx ?? data.txId ?? null);
      const gasNote = data.gasTopup?.toppedUp
        ? ` Auto BNB top-up ${data.gasTopup.topup?.amount ?? ""} (${data.gasTopup.topup?.explorerTx ?? "ok"}).`
        : "";
      setMsg(
        `Transfer submitted → Toobit ${data.toobit?.address ?? ""} (${data.toobit?.chainType ?? "BSC"}).${gasNote} After credit: Spot → Futures, then open a leveraged position.`,
      );
      refresh();
    });
  }

  function onTopupGas() {
    if (
      !confirm(
        "Send BNB from the master gas wallet to this account’s BEP20 address?\n\nReal on-chain BSC transfer.",
      )
    ) {
      return;
    }
    startTransition(async () => {
      setErr(null);
      setMsg(null);
      const res = await topupAccountBnb({ accountId });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      const data = res.data as {
        topup?: { explorerTx?: string; amount?: number; to?: string };
        balanceAfter?: number;
      };
      setLastTx(data.topup?.explorerTx ?? null);
      setMsg(
        `BNB top-up ${data.topup?.amount ?? ""} → ${data.topup?.to ?? ""}. Balance now ~${data.balanceAfter ?? "?"} BNB.`,
      );
      refresh();
    });
  }

  function onInternalTransfer(direction: "spot_to_futures" | "futures_to_spot") {
    const n = Number(internalAmt);
    if (!(n > 0)) {
      setErr("Internal transfer amount must be > 0");
      return;
    }
    const label =
      direction === "spot_to_futures" ? "Spot → Futures" : "Futures → Spot";
    if (!confirm(`Toobit internal transfer ${label}: ${n} USDT?`)) return;
    startTransition(async () => {
      setErr(null);
      setMsg(null);
      const res = await transferToobitInternal({
        direction,
        amount: n,
        accountId,
      });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setMsg(`${label} OK: ${n} USDT`);
      refresh();
    });
  }

  function onSpotBuy() {
    const n = Number(buyUsdt);
    if (!(n > 0)) {
      setErr("Buy amount (USDT) must be > 0");
      return;
    }
    if (!confirm(`Toobit spot MARKET BUY BTC with ${n} USDT?`)) return;
    startTransition(async () => {
      setErr(null);
      setMsg(null);
      const res = await toobitBtcOrder({ side: "buy", amount: n });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setMsg(`Spot buy OK: ${JSON.stringify(res.data)}`);
      refresh();
    });
  }

  function onSpotSell() {
    const n = Number(sellBtc);
    if (!(n > 0)) {
      setErr("Sell amount (BTC) must be > 0");
      return;
    }
    if (!confirm(`Toobit spot MARKET SELL ${n} BTC?`)) return;
    startTransition(async () => {
      setErr(null);
      setMsg(null);
      const res = await toobitBtcOrder({ side: "sell", amount: n });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setMsg(`Spot sell OK: ${JSON.stringify(res.data)}`);
      refresh();
    });
  }

  function onOpenPosition() {
    const m = Number(marginUsdt);
    if (!(m > 0)) {
      setErr("Margin (USDT) must be > 0");
      return;
    }
    if (futBal != null && futBal.available < m) {
      setErr(
        `Futures available ${futBal.available.toFixed(4)} USDT < margin ${m}. Transfer Spot → Futures first.`,
      );
      return;
    }
    const label = side === "long" ? "LONG" : "SHORT";
    if (
      !confirm(
        `Open ${label} BTC-SWAP-USDT\nMargin: ${m} USDT\nLeverage: ${leverage}x\nNotional ≈ $${notional.toFixed(2)}\n\nMarket order on Toobit futures.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      setErr(null);
      setMsg(null);
      const res = await toobitFuturesOrder({
        side,
        marginUsdt: m,
        leverage,
        accountId,
      });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      const data = res.data as {
        orderId?: string;
        side?: string;
        leverage?: number;
        notionalUsdt?: number;
        quantity?: number;
        markPrice?: number;
        status?: string;
      };
      setMsg(
        `Opened ${data.side ?? label} · ${data.leverage ?? leverage}x · notional $${Number(data.notionalUsdt ?? notional).toFixed(2)} · qty ${data.quantity ?? "?"} · mark $${Number(data.markPrice ?? 0).toFixed(1)} · order ${data.orderId ?? "?"} (${data.status ?? "ok"})`,
      );
      refresh();
    });
  }

  function onClose(pos: FuturesPos) {
    const s = pos.side.toUpperCase() === "SHORT" ? "SHORT" : "LONG";
    if (
      !confirm(
        `Flash-close ${s} ${pos.symbol}?\nSize: ${pos.position} · uPnL: ${pos.unrealizedPnL.toFixed(4)} USDT`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      setErr(null);
      setMsg(null);
      const res = await toobitFuturesClose({
        side: s,
        symbol: pos.symbol,
        accountId,
      });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      const data = res.data as { orderId?: string };
      setMsg(`Closed ${s} · order ${data.orderId ?? "ok"}`);
      refresh();
    });
  }

  const futuresAvail = futBal?.available ?? null;
  const canOpen =
    Number(marginUsdt) > 0 &&
    (futuresAvail == null || futuresAvail >= Number(marginUsdt));

  return (
    <section className="mb-8 rounded-xl border border-white/[.1] bg-white/[.02] p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-50">Toobit ops</h2>
          <p className="mt-1 max-w-2xl text-xs text-zinc-400">
            Deposit USDT (BEP20) → move Spot → Futures → open leveraged
            BTC-SWAP-USDT (USDT-M). Long / Short with adjustable leverage.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={pending}
          className="rounded-lg border border-white/[.12] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[.04] disabled:opacity-50"
        >
          {pending ? "Loading…" : "Refresh"}
        </button>
      </div>

      {preview && (
        <div className="mb-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <Info label="From (HD BEP20)" value={preview.fromAddress} mono />
          <Info
            label="On-chain USDT"
            value={`${preview.onChainUsdt.toFixed(4)} USDT`}
          />
          <Info
            label={`Gas (${preview.nativeSymbol})`}
            value={`${preview.nativeBalance.toFixed(6)}${preview.needsGasTopup ? " · needs top-up" : ""}`}
          />
          <Info
            label="Toobit spot USDT"
            value={`${(spotUsdt ?? preview.toobitSpotUsdt).toFixed(4)} USDT`}
          />
          <Info
            label="Futures available"
            value={
              futuresAvail != null
                ? `${futuresAvail.toFixed(4)} USDT`
                : "—"
            }
          />
          <Info
            label="Futures uPnL"
            value={
              futBal
                ? `${futBal.unrealizedPnl >= 0 ? "+" : ""}${futBal.unrealizedPnl.toFixed(4)} USDT`
                : "—"
            }
          />
          <Info
            label="Toobit deposit"
            value={preview.toobitDeposit.address}
            mono
            className="sm:col-span-2"
          />
        </div>
      )}

      {preview?.gasWallet && (
        <div className="mb-4 rounded-lg border border-amber-500/25 bg-amber-500/[.06] px-4 py-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-medium text-amber-100">
                BSC master gas wallet (BNB only)
              </h3>
              <p className="mt-1 text-[11px] text-zinc-400">
                Fund this address with BNB. Transfer auto-tops up the HD
                address when gas is below {preview.gasWallet.minBnb} BNB
                (sends {preview.gasWallet.topupBnb} BNB).
              </p>
              <div className="mt-2 grid gap-2 text-xs sm:grid-cols-3">
                <Info
                  label="Gas wallet"
                  value={preview.gasWallet.address}
                  mono
                />
                <Info
                  label="Master BNB"
                  value={`${preview.gasWallet.balance.toFixed(6)} BNB${preview.gasWallet.funded ? "" : " · fund me"}`}
                />
                <Info
                  label="Source"
                  value={
                    preview.gasWallet.source === "hd"
                      ? `HD index ${preview.gasWallet.hdIndex ?? "—"}`
                      : "GAS_WALLET_PRIVATE_KEY"
                  }
                />
              </div>
              <a
                href={preview.gasWallet.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-block text-[11px] text-indigo-300 hover:underline"
              >
                Open on BscScan
              </a>
            </div>
            <button
              type="button"
              disabled={pending || !preview.gasWallet.funded}
              onClick={onTopupGas}
              className="shrink-0 rounded-lg border border-amber-400/40 bg-amber-500/20 px-3 py-2 text-xs font-medium text-amber-100 hover:bg-amber-500/30 disabled:opacity-40"
            >
              Top up HD now
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-12">
        {/* On-chain deposit */}
        <div className="rounded-lg border border-sky-500/20 bg-sky-500/[.06] p-4 xl:col-span-3">
          <h3 className="text-sm font-medium text-sky-200">
            1. Deposit → Toobit
          </h3>
          <p className="mt-1 text-[11px] text-zinc-500">
            On-chain BSC/BEP20 USDT into Toobit spot.
          </p>
          <label className="mt-3 block text-[11px] text-zinc-400">
            Amount (USDT)
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              type="number"
              min="0.01"
              step="0.01"
              className="mt-1 w-full rounded-md border border-white/[.12] bg-black/30 px-2.5 py-2 text-sm text-zinc-100"
            />
          </label>
          <button
            type="button"
            disabled={pending}
            onClick={onTransfer}
            className="mt-3 w-full rounded-lg bg-sky-500 px-3 py-2 text-sm font-semibold text-black hover:bg-sky-400 disabled:opacity-50"
          >
            Transfer to Toobit
          </button>
        </div>

        {/* Spot ↔ Futures */}
        <div className="rounded-lg border border-violet-500/20 bg-violet-500/[.06] p-4 xl:col-span-3">
          <h3 className="text-sm font-medium text-violet-200">
            2. Spot ↔ Futures
          </h3>
          <p className="mt-1 text-[11px] text-zinc-500">
            Move credited spot USDT into futures margin wallet.
          </p>
          <label className="mt-3 block text-[11px] text-zinc-400">
            Amount (USDT)
            <input
              value={internalAmt}
              onChange={(e) => setInternalAmt(e.target.value)}
              type="number"
              min="0.01"
              step="0.01"
              className="mt-1 w-full rounded-md border border-white/[.12] bg-black/30 px-2.5 py-2 text-sm text-zinc-100"
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => onInternalTransfer("spot_to_futures")}
              className="rounded-lg bg-violet-500 px-2 py-2 text-xs font-semibold text-white hover:bg-violet-400 disabled:opacity-50"
            >
              Spot → Fut
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => onInternalTransfer("futures_to_spot")}
              className="rounded-lg border border-violet-400/40 px-2 py-2 text-xs font-semibold text-violet-100 hover:bg-violet-500/20 disabled:opacity-50"
            >
              Fut → Spot
            </button>
          </div>
        </div>

        {/* Spot market buy/sell */}
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/[.06] p-4 xl:col-span-3">
          <h3 className="text-sm font-medium text-amber-100">
            Spot · BTCUSDT
          </h3>
          <p className="mt-1 text-[11px] text-zinc-500">
            Master account market buy (USDT) / sell (BTC). Kill-switch:
            TOOBIT_LIVE_ORDERS.
          </p>
          <label className="mt-3 block text-[11px] text-zinc-400">
            Buy with USDT
            <input
              value={buyUsdt}
              onChange={(e) => setBuyUsdt(e.target.value)}
              type="number"
              min="1"
              step="0.1"
              className="mt-1 w-full rounded-md border border-white/[.12] bg-black/30 px-2.5 py-2 text-sm text-zinc-100"
            />
          </label>
          <button
            type="button"
            disabled={pending}
            onClick={onSpotBuy}
            className="mt-2 w-full rounded-lg bg-amber-400 px-3 py-2 text-xs font-semibold text-black hover:bg-amber-300 disabled:opacity-50"
          >
            Market buy BTC
          </button>
          <label className="mt-3 block text-[11px] text-zinc-400">
            Sell BTC qty
            <input
              value={sellBtc}
              onChange={(e) => setSellBtc(e.target.value)}
              type="number"
              min="0.00001"
              step="0.00001"
              className="mt-1 w-full rounded-md border border-white/[.12] bg-black/30 px-2.5 py-2 text-sm text-zinc-100"
            />
          </label>
          <button
            type="button"
            disabled={pending}
            onClick={onSpotSell}
            className="mt-2 w-full rounded-lg border border-amber-400/40 px-3 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/20 disabled:opacity-50"
          >
            Market sell BTC
          </button>
        </div>

        {/* Futures trade ticket */}
        <div className="rounded-lg border border-white/[.12] bg-gradient-to-b from-white/[.04] to-transparent p-4 xl:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-zinc-50">
                3. Futures · BTC-SWAP
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                Market open · margin × lev
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-white/[.12] p-0.5">
              <button
                type="button"
                onClick={() => setSide("long")}
                className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                  side === "long"
                    ? "bg-emerald-500 text-black"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Long
              </button>
              <button
                type="button"
                onClick={() => setSide("short")}
                className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                  side === "short"
                    ? "bg-rose-500 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Short
              </button>
            </div>
          </div>

          <label className="mt-3 block text-[11px] text-zinc-400">
            Margin (USDT)
            <input
              value={marginUsdt}
              onChange={(e) => setMarginUsdt(e.target.value)}
              type="number"
              min="1"
              step="0.1"
              className="mt-1 w-full rounded-md border border-white/[.12] bg-black/30 px-2.5 py-2 text-sm text-zinc-100"
            />
          </label>

          <div className="mt-3">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Leverage</span>
              <span className="font-mono text-sm font-semibold text-zinc-100">
                {leverage}x
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              step={1}
              value={leverage}
              onChange={(e) => setLeverage(Number(e.target.value))}
              className="mt-2 w-full accent-amber-400"
            />
            <div className="mt-2 flex flex-wrap gap-1">
              {LEVERAGE_PRESETS.map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setLeverage(lv)}
                  className={`rounded px-2 py-0.5 text-[10px] font-medium ${
                    leverage === lv
                      ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40"
                      : "bg-white/[.04] text-zinc-500 hover:text-zinc-300"
                  }`}
                >
                  {lv}x
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 rounded-md border border-white/[.08] bg-black/20 px-3 py-2 text-[11px]">
            <div>
              <div className="text-zinc-500">Notional</div>
              <div className="font-medium text-zinc-100">
                ${notional.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Fut. avail</div>
              <div className="font-medium text-zinc-100">
                {futuresAvail != null ? `${futuresAvail.toFixed(2)} U` : "—"}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={pending || !canOpen}
            onClick={onOpenPosition}
            className={`mt-3 w-full rounded-lg px-3 py-2.5 text-sm font-bold transition disabled:opacity-50 ${
              side === "long"
                ? "bg-emerald-500 text-black hover:bg-emerald-400"
                : "bg-rose-500 text-white hover:bg-rose-400"
            }`}
          >
            {side === "long"
              ? `Open Long · ${leverage}x`
              : `Open Short · ${leverage}x`}
          </button>
        </div>
      </div>

      {/* Open positions */}
      <div className="mt-4 rounded-lg border border-white/[.08] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-medium text-zinc-200">
            Open positions
          </h3>
          <span className="text-[11px] text-zinc-500">
            {positions.length === 0
              ? "None"
              : `${positions.length} active`}
          </span>
        </div>
        {positions.length === 0 ? (
          <p className="text-xs text-zinc-500">
            No open BTC-SWAP-USDT positions on Toobit futures.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wide text-zinc-500">
                <tr className="border-b border-white/[.06]">
                  <th className="py-2 pr-3 font-medium">Side</th>
                  <th className="py-2 pr-3 font-medium">Size</th>
                  <th className="py-2 pr-3 font-medium">Lev</th>
                  <th className="py-2 pr-3 font-medium">Entry</th>
                  <th className="py-2 pr-3 font-medium">Mark</th>
                  <th className="py-2 pr-3 font-medium">uPnL</th>
                  <th className="py-2 pr-3 font-medium">Liq</th>
                  <th className="py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {positions.map((p) => {
                  const isLong = p.side.toUpperCase() !== "SHORT";
                  const pnl = Number(p.unrealizedPnL) || 0;
                  return (
                    <tr
                      key={`${p.symbol}-${p.side}`}
                      className="border-b border-white/[.04]"
                    >
                      <td className="py-2.5 pr-3">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            isLong
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {isLong ? "LONG" : "SHORT"}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-zinc-200">
                        {p.position}
                      </td>
                      <td className="py-2.5 pr-3 text-zinc-300">
                        {p.leverage}x
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-zinc-300">
                        {p.avgPrice.toFixed(1)}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-zinc-300">
                        {p.markPrice.toFixed(1)}
                      </td>
                      <td
                        className={`py-2.5 pr-3 font-mono font-medium ${
                          pnl >= 0 ? "text-emerald-300" : "text-rose-300"
                        }`}
                      >
                        {pnl >= 0 ? "+" : ""}
                        {pnl.toFixed(4)}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-zinc-500">
                        {p.liquidationPrice
                          ? p.liquidationPrice.toFixed(1)
                          : "—"}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => onClose(p)}
                          className="rounded-md border border-rose-400/30 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-500/15 disabled:opacity-50"
                        >
                          Close
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {err && (
        <p className="mt-4 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {err}
        </p>
      )}
      {msg && (
        <p className="mt-4 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {msg}
        </p>
      )}
      {lastTx && (
        <p className="mt-2 text-xs">
          <a
            href={lastTx.startsWith("http") ? lastTx : undefined}
            target="_blank"
            rel="noreferrer"
            className="text-indigo-300 hover:underline"
          >
            {lastTx}
          </a>
        </p>
      )}
    </section>
  );
}

function Info({
  label,
  value,
  mono,
  className = "",
}: {
  label: string;
  value: string;
  mono?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`rounded-md border border-white/[.08] px-3 py-2 ${className}`}
    >
      <div className="text-[10px] uppercase tracking-wide text-zinc-500">
        {label}
      </div>
      <div
        className={`mt-0.5 break-all text-zinc-200 ${mono ? "font-mono text-[11px]" : "text-sm font-medium"}`}
        title={value}
      >
        {value}
      </div>
    </div>
  );
}
