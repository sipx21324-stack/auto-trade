"use client";

import { useEffect, useState, useTransition } from "react";
import {
  getLbankSpotBalance,
  lbankBtcOrder,
  previewTransferToLbank,
  transferToLbank,
  type LbankPreview,
} from "./actions";

type Props = { accountId: number };

function formatLbankOrder(data: unknown) {
  if (data && typeof data === "object" && "order" in data) {
    return (data as { order: unknown }).order;
  }
  return data;
}

export function LbankOpsPanel({ accountId }: Props) {
  const [pending, startTransition] = useTransition();
  const [preview, setPreview] = useState<LbankPreview | null>(null);
  const [spotUsdt, setSpotUsdt] = useState<number | null>(null);
  const [amount, setAmount] = useState("2");
  const [buyUsdt, setBuyUsdt] = useState("2");
  const [sellBtc, setSellBtc] = useState("0.0001");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [lastTx, setLastTx] = useState<string | null>(null);

  function refresh() {
    startTransition(async () => {
      setErr(null);
      const [p, s] = await Promise.all([
        previewTransferToLbank(accountId, "bep20"),
        getLbankSpotBalance(),
      ]);
      if (!p.ok) {
        setErr(p.error);
        return;
      }
      setPreview(p.data as LbankPreview);
      if (s.ok) {
        const usable = Number((s.data as { usable?: number })?.usable ?? 0);
        setSpotUsdt(usable);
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
        `Send ${n} USDT BEP20 from this account HD wallet to LBank deposit address?\n\nThis is a real on-chain transfer.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      setErr(null);
      setMsg(null);
      const res = await transferToLbank({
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
        lbank?: { address?: string };
      };
      setLastTx(data.explorerTx ?? data.txId ?? null);
      setMsg(
        `Transfer submitted → LBank ${data.lbank?.address ?? ""}. Wait for confirmations, then refresh spot balance before Buy/Sell.`,
      );
      refresh();
    });
  }

  function onBuy() {
    const n = Number(buyUsdt);
    if (!(n > 0)) {
      setErr("Buy amount (USDT) must be > 0");
      return;
    }
    if (!confirm(`LBank spot MARKET BUY BTC with ${n} USDT?`)) return;
    startTransition(async () => {
      setErr(null);
      setMsg(null);
      const res = await lbankBtcOrder({ side: "buy", amount: n });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setMsg(`Buy OK: ${JSON.stringify(formatLbankOrder(res.data))}`);
      refresh();
    });
  }

  function onSell() {
    const n = Number(sellBtc);
    if (!(n > 0)) {
      setErr("Sell amount (BTC) must be > 0");
      return;
    }
    if (!confirm(`LBank spot MARKET SELL ${n} BTC?`)) return;
    startTransition(async () => {
      setErr(null);
      setMsg(null);
      const res = await lbankBtcOrder({ side: "sell", amount: n });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setMsg(`Sell OK: ${JSON.stringify(formatLbankOrder(res.data))}`);
      refresh();
    });
  }

  return (
    <section className="mb-8 rounded-xl border border-white/[.1] bg-white/[.02] p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-zinc-50">LBank ops</h2>
          <p className="mt-1 text-xs text-zinc-400">
            1) Transfer USDT BEP20 from this account wallet → LBank deposit.
            2) After LBank credits spot, Buy/Sell BTC on spot market.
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
          <Info
            label="From (HD BEP20)"
            value={preview.fromAddress}
            mono
          />
          <Info
            label="On-chain USDT"
            value={`${preview.onChainUsdt.toFixed(4)} USDT`}
          />
          <Info
            label={`Gas (${preview.nativeSymbol})`}
            value={preview.nativeBalance.toFixed(6)}
          />
          <Info
            label="LBank spot USDT"
            value={`${(spotUsdt ?? preview.lbankSpotUsdt).toFixed(4)} USDT`}
          />
          <Info
            label="LBank deposit"
            value={preview.lbankDeposit.address}
            mono
            className="sm:col-span-2"
          />
          <Info
            label="Deposit network"
            value={preview.lbankDeposit.networkName}
          />
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/[.06] p-4">
          <h3 className="text-sm font-medium text-amber-200">
            Transfer → LBank
          </h3>
          <p className="mt-1 text-[11px] text-zinc-500">
            On-chain BEP20 USDT. Needs BNB for gas on the HD address.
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
            className="mt-3 w-full rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-black hover:bg-amber-400 disabled:opacity-50"
          >
            Transfer to LBank
          </button>
        </div>

        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/[.06] p-4">
          <h3 className="text-sm font-medium text-emerald-200">Buy BTC</h3>
          <p className="mt-1 text-[11px] text-zinc-500">
            Spot market buy — spend USDT on LBank (after deposit credits).
          </p>
          <label className="mt-3 block text-[11px] text-zinc-400">
            Spend (USDT)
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
            disabled={pending || (spotUsdt != null && spotUsdt < 1)}
            onClick={onBuy}
            className="mt-3 w-full rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
          >
            Buy BTC
          </button>
        </div>

        <div className="rounded-lg border border-rose-500/20 bg-rose-500/[.06] p-4">
          <h3 className="text-sm font-medium text-rose-200">Sell BTC</h3>
          <p className="mt-1 text-[11px] text-zinc-500">
            Spot market sell — BTC quantity on LBank.
          </p>
          <label className="mt-3 block text-[11px] text-zinc-400">
            Amount (BTC)
            <input
              value={sellBtc}
              onChange={(e) => setSellBtc(e.target.value)}
              type="number"
              min="0.0001"
              step="0.0001"
              className="mt-1 w-full rounded-md border border-white/[.12] bg-black/30 px-2.5 py-2 text-sm text-zinc-100"
            />
          </label>
          <button
            type="button"
            disabled={pending}
            onClick={onSell}
            className="mt-3 w-full rounded-lg bg-rose-500 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-400 disabled:opacity-50"
          >
            Sell BTC
          </button>
        </div>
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
    <div className={`rounded-md border border-white/[.08] px-3 py-2 ${className}`}>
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
