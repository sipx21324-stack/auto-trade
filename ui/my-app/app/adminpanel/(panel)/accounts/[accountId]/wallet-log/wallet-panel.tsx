"use client";

import { useMemo, useState, useTransition } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, ExternalLink } from "lucide-react";
import type {
  AdminAccountDepositStatus,
  AdminSpotHolding,
} from "@/lib/dal";
import type { Account } from "@/lib/types";
import {
  DEPOSIT_NETWORKS,
  EXPLORER_ADDRESS_URL,
  NETWORK_CHAIN,
  NETWORK_CODE,
  formatUsdt,
  truncateAddress,
  type DepositNetwork,
} from "@/lib/networks";
import { adminManualLedgerAdjust } from "./actions";

const SPOT_ORDER = ["BTC", "ETH", "SOL", "XRP", "TRX"] as const;

const SPOT_META: Record<
  string,
  { label: string; chip: string; accent: string }
> = {
  BTC: { label: "Bitcoin", chip: "bg-[#F7931A]", accent: "text-amber-300" },
  ETH: { label: "Ethereum", chip: "bg-[#627EEA]", accent: "text-indigo-300" },
  SOL: { label: "Solana", chip: "bg-[#9945FF]", accent: "text-violet-300" },
  XRP: { label: "XRP", chip: "bg-zinc-700", accent: "text-zinc-200" },
  TRX: { label: "TRON", chip: "bg-[#FF0013]", accent: "text-rose-300" },
};

function fmtNum(n: number, digits = 6) {
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  });
}

function CopyBtn({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* ignore */
        }
      }}
      className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-500 text-[13px] font-semibold text-white transition hover:bg-indigo-400"
    >
      {copied ? <Check size={16} /> : <Copy size={16} />}
      {copied ? "Copied" : "Copy address"}
    </button>
  );
}

function ManualChargeForm({
  accountId,
  currentBalance,
}: {
  accountId: number;
  currentBalance: number;
}) {
  const [kind, setKind] = useState<"deposit" | "withdrawal">("deposit");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("Admin manual credit");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function setKindAndNote(next: "deposit" | "withdrawal") {
    setKind(next);
    const defaultNote =
      next === "deposit" ? "Admin manual credit" : "Admin manual debit";
    // Keep custom note unless it was still the previous default.
    setNote((prev) => {
      if (
        !prev.trim() ||
        prev === "Admin manual credit" ||
        prev === "Admin manual debit"
      ) {
        return defaultNote;
      }
      return prev;
    });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const n = Number(amount);
    const noteTrim = note.trim();
    if (!(n > 0)) {
      setErr("Enter a valid amount > 0");
      return;
    }
    if (!noteTrim) {
      setErr("Note is required (e.g. Admin manual credit)");
      return;
    }
    if (kind === "withdrawal" && n > currentBalance + 1e-9) {
      setErr(`Insufficient ledger balance (${fmtNum(currentBalance)} USDT)`);
      return;
    }
    const label = kind === "deposit" ? "credit" : "debit";
    if (
      !window.confirm(
        `${label.toUpperCase()} ${n} USDT on account #${accountId}?\n\nNote: ${noteTrim}\n\nThis updates the trading ledger.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await adminManualLedgerAdjust({
        accountId,
        amount: n,
        kind,
        note: noteTrim,
      });
      if (!res.ok) {
        setErr(res.error);
        return;
      }
      setMsg(
        kind === "deposit"
          ? `Credited ${fmtNum(n)} USDT to ledger.`
          : `Debited ${fmtNum(n)} USDT from ledger.`,
      );
      setAmount("");
      setNote(
        kind === "deposit" ? "Admin manual credit" : "Admin manual debit",
      );
    });
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[13px] font-semibold text-white">
            Manual ledger adjust
          </h3>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Credit or debit trading USDT (posts to ledger). Note is required.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-white/[0.12] p-0.5">
          <button
            type="button"
            onClick={() => setKindAndNote("deposit")}
            className={`rounded-md px-3 py-1.5 text-[11px] font-medium ${
              kind === "deposit"
                ? "bg-emerald-500/20 text-emerald-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Credit (+)
          </button>
          <button
            type="button"
            onClick={() => setKindAndNote("withdrawal")}
            className={`rounded-md px-3 py-1.5 text-[11px] font-medium ${
              kind === "withdrawal"
                ? "bg-rose-500/20 text-rose-300"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Debit (−)
          </button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_1.2fr_auto]">
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wide text-zinc-500">
            Amount (USDT)
          </span>
          <input
            type="number"
            inputMode="decimal"
            min="0.01"
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="10"
            required
            className="h-10 w-full rounded-xl border border-white/[0.1] bg-[#09090b] px-3 font-mono text-[13px] text-white outline-none focus:border-indigo-500/50"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[10px] uppercase tracking-wide text-zinc-500">
            Note (required)
          </span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Admin manual credit"
            maxLength={200}
            required
            className="h-10 w-full rounded-xl border border-white/[0.1] bg-[#09090b] px-3 text-[13px] text-white outline-none focus:border-indigo-500/50"
          />
        </label>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={pending}
            className={`h-10 w-full rounded-xl px-4 text-[13px] font-semibold transition disabled:opacity-50 sm:w-auto ${
              kind === "deposit"
                ? "bg-emerald-500 text-[#09090b] hover:bg-emerald-400"
                : "bg-rose-500 text-white hover:bg-rose-400"
            }`}
          >
            {pending ? "…" : kind === "deposit" ? "Credit" : "Debit"}
          </button>
        </div>
      </div>

      {err && <p className="mt-2 text-[12px] text-rose-400">{err}</p>}
      {msg && <p className="mt-2 text-[12px] text-emerald-400">{msg}</p>}
    </form>
  );
}

export function WalletPanel({
  account,
  depositStatus,
  spotHoldings = [],
  toobitSentUsd = 0,
}: {
  account: Account | null;
  depositStatus: AdminAccountDepositStatus | null;
  spotHoldings?: AdminSpotHolding[];
  /** Sum of successful transfer_to_exchange ops for this account (Toobit hot wallet). */
  toobitSentUsd?: number;
}) {
  const [network, setNetwork] = useState<DepositNetwork>("trc20");

  const tradingBalance = Number(
    depositStatus?.accountBalance ?? account?.balance ?? 0,
  );
  const frozenBalance = Number(account?.frozenBalance ?? 0);
  const accountId = account?.id ?? 0;
  const eurBal = Number(depositStatus?.balanceEur ?? 0);
  const gbpBal = Number(depositStatus?.balanceGbp ?? 0);
  const onChainTrx = Number(depositStatus?.onChainTrx ?? 0);

  const networks = useMemo(
    () =>
      DEPOSIT_NETWORKS.map((id) => {
        const row = depositStatus?.networks?.find((n) => n.network === id);
        const address = row?.address ?? null;
        return {
          network: id,
          address,
          onChain: Number(row?.onChainUsdt ?? 0),
          explorer:
            row?.explorerUrl ??
            (address ? EXPLORER_ADDRESS_URL[id](address) : null),
        };
      }),
    [depositStatus],
  );

  const onChainTotal = networks.reduce((s, n) => s + n.onChain, 0);
  const spotByAsset = Object.fromEntries(
    spotHoldings.map((h) => [h.asset.toUpperCase(), Number(h.amount) || 0]),
  );
  const spotTrx = Number(spotByAsset.TRX ?? 0);

  // Same as user wallet: ledger + fiat — do NOT add on-chain deposit leftovers.
  const totalUsdt = tradingBalance + eurBal * 1.15 + gbpBal * 1.34;

  const active = networks.find((n) => n.network === network) ?? networks[0];

  return (
    <section className="mb-10 overflow-hidden rounded-2xl border border-white/[.1] bg-[#0c0c0e]">
      {/* Hero — mirrors user wallet */}
      <div className="border-b border-white/[.06] px-5 py-8 sm:px-8">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-400">
              Admin · User wallet
            </p>
            <p className="mt-1 text-[13px] text-zinc-500">
              {account?.label ?? `Account #${account?.id ?? "—"}`}
              {account ? ` · ${account.type}` : ""}
              {account
                ? ` · owner #${account.userId}${
                    account.user?.email ? ` · ${account.user.email}` : ""
                  }`
                : ""}
            </p>
          </div>
          {account && (
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                account.isActive
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-zinc-500/15 text-zinc-400"
              }`}
            >
              {account.isActive ? "Active" : "Inactive"}
            </span>
          )}
        </div>

        <div className="text-center">
          <p className="text-[12px] font-medium tracking-wide text-zinc-500">
            Trading balance (ledger)
          </p>
          <p className="mt-2 text-[clamp(2.2rem,8vw,3rem)] font-semibold leading-none tracking-tight text-white tabular-nums">
            {fmtNum(totalUsdt)}
          </p>
          <p className="mt-2 text-[14px] text-zinc-500">USDT</p>
          <p className="mt-3 text-[11px] text-zinc-600">
            USDT {fmtNum(tradingBalance)} · EUR {fmtNum(eurBal, 4)} · GBP{" "}
            {fmtNum(gbpBal, 4)}
          </p>
        </div>

        {/* Where money sits — separate pots, not summed into hero */}
        <div className="mt-6 grid gap-2 sm:grid-cols-3">
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 text-center">
            <p className="text-[10px] uppercase tracking-wide text-zinc-500">
              On-chain remaining
            </p>
            <p className="mt-1 font-mono text-[15px] font-semibold tabular-nums text-emerald-300">
              {fmtNum(onChainTotal)}
            </p>
            <p className="mt-0.5 text-[10px] text-zinc-600">
              HD deposit wallets
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 text-center">
            <p className="text-[10px] uppercase tracking-wide text-zinc-500">
              Toobit hot / futures
            </p>
            <p className="mt-1 font-mono text-[15px] font-semibold tabular-nums text-violet-300">
              {fmtNum(toobitSentUsd)}
            </p>
            <p className="mt-0.5 text-[10px] text-zinc-600">
              Sent to exchange (ops)
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 text-center">
            <p className="text-[10px] uppercase tracking-wide text-zinc-500">
              Frozen (bets)
            </p>
            <p className="mt-1 font-mono text-[15px] font-semibold tabular-nums text-amber-300">
              {fmtNum(frozenBalance)}
            </p>
            <p className="mt-0.5 text-[10px] text-zinc-600">In open positions</p>
          </div>
        </div>

        {accountId > 0 && (
          <div className="mt-5">
            <ManualChargeForm
              accountId={accountId}
              currentBalance={tradingBalance}
            />
          </div>
        )}
      </div>

      {/* Assets list */}
      <div className="px-5 py-5 sm:px-8">
        <div className="mb-3 flex items-end justify-between">
          <h2 className="text-[13px] font-semibold tracking-wide text-white">
            Assets
          </h2>
          <span className="text-[11px] text-zinc-600">
            Ledger · Spot · On-chain
          </span>
        </div>

        <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02]">
          <li className="flex items-center gap-3 px-4 py-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#26A17B] text-[9px] font-bold tracking-wide text-white">
              USDT
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold text-white">
                USDT
              </span>
              <span className="block text-[11px] text-zinc-500">
                Trading ledger balance
              </span>
            </span>
            <span className="text-end">
              <span className="block font-mono text-[14px] font-semibold tabular-nums text-white">
                {fmtNum(tradingBalance)}
              </span>
              <span className="block text-[10px] text-zinc-600">USDT</span>
            </span>
          </li>

          {(toobitSentUsd > 0 || frozenBalance > 0) && (
            <li className="flex items-center gap-3 px-4 py-3.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-violet-600 text-[9px] font-bold tracking-wide text-white">
                TB
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-white">
                  Toobit hot wallet
                </span>
                <span className="block text-[11px] text-zinc-500">
                  Sent to exchange
                  {frozenBalance > 0
                    ? ` · frozen ${fmtNum(frozenBalance)}`
                    : ""}
                </span>
              </span>
              <span className="text-end">
                <span className="block font-mono text-[14px] font-semibold tabular-nums text-violet-300">
                  {fmtNum(toobitSentUsd)}
                </span>
                <span className="block text-[10px] text-zinc-600">USDT</span>
              </span>
            </li>
          )}

          <li className="flex items-center gap-3 px-4 py-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sky-700 text-[9px] font-bold tracking-wide text-white">
              EUR
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold text-white">
                Euro
              </span>
              <span className="block text-[11px] text-zinc-500">EUR wallet</span>
            </span>
            <span className="text-end">
              <span className="block font-mono text-[14px] font-semibold tabular-nums text-sky-300">
                {fmtNum(eurBal, 4)}
              </span>
              <span className="block text-[10px] text-zinc-600">EUR</span>
            </span>
          </li>

          <li className="flex items-center gap-3 px-4 py-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-700 text-[9px] font-bold tracking-wide text-white">
              GBP
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold text-white">
                Pound
              </span>
              <span className="block text-[11px] text-zinc-500">GBP wallet</span>
            </span>
            <span className="text-end">
              <span className="block font-mono text-[14px] font-semibold tabular-nums text-violet-300">
                {fmtNum(gbpBal, 4)}
              </span>
              <span className="block text-[10px] text-zinc-600">GBP</span>
            </span>
          </li>

          {/* TRON / TRX — on-chain gas + spot */}
          <li className="flex items-center gap-3 px-4 py-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#FF0013] text-[9px] font-bold tracking-wide text-white">
              TRX
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold text-white">
                TRON
              </span>
              <span className="block text-[11px] text-zinc-500">
                On-chain gas {fmtNum(onChainTrx, 4)} TRX
                {spotTrx > 0 ? ` · Spot ${fmtNum(spotTrx, 4)}` : ""}
              </span>
            </span>
            <span className="text-end">
              <span className="block font-mono text-[14px] font-semibold tabular-nums text-rose-300">
                {fmtNum(onChainTrx + spotTrx, 4)}
              </span>
              <span className="block text-[10px] text-zinc-600">TRX</span>
            </span>
          </li>

          {SPOT_ORDER.filter((a) => a !== "TRX").map((asset) => {
            const meta = SPOT_META[asset];
            const amount = Number(spotByAsset[asset] ?? 0);
            return (
              <li key={asset} className="flex items-center gap-3 px-4 py-3.5">
                <span
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-[9px] font-bold tracking-wide text-white ${meta.chip}`}
                >
                  {asset}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-white">
                    {meta.label}
                  </span>
                  <span className="block text-[11px] text-zinc-500">Spot</span>
                </span>
                <span className="text-end">
                  <span
                    className={`block font-mono text-[14px] font-semibold tabular-nums ${meta.accent}`}
                  >
                    {fmtNum(amount)}
                  </span>
                  <span className="block text-[10px] text-zinc-600">{asset}</span>
                </span>
              </li>
            );
          })}

          {networks.map((n) => (
            <li key={n.network}>
              <button
                type="button"
                onClick={() => setNetwork(n.network)}
                className={`flex w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-white/[0.03] ${
                  network === n.network ? "bg-white/[0.04]" : ""
                }`}
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/[0.08] bg-white/[0.04] text-[10px] font-bold text-zinc-300">
                  {NETWORK_CODE[n.network].slice(0, 3)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-white">
                    USDT · {NETWORK_CODE[n.network]}
                  </span>
                  <span className="block truncate font-mono text-[11px] text-zinc-500">
                    {n.address
                      ? truncateAddress(n.address)
                      : `${NETWORK_CHAIN[n.network]} · no address`}
                  </span>
                </span>
                <span className="text-end">
                  <span className="block font-mono text-[14px] font-semibold tabular-nums text-white">
                    {fmtNum(n.onChain)}
                  </span>
                  <span className="block text-[10px] text-zinc-600">
                    On-chain
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Deposit address card — like user charge-crypto */}
      <div className="border-t border-white/[.06] px-5 py-6 sm:px-8">
        <div className="mb-4 flex gap-2">
          {DEPOSIT_NETWORKS.map((id) => {
            const on = network === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setNetwork(id)}
                className={`flex-1 rounded-xl px-2 py-2.5 text-center text-[12px] font-semibold transition ${
                  on
                    ? "bg-indigo-500 text-white"
                    : "bg-white/[0.04] text-zinc-400 hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                {NETWORK_CODE[id]}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col items-center gap-5 rounded-2xl border border-white/[0.08] bg-[#09090b] p-5">
          <div className="rounded-2xl bg-white p-3">
            {active?.address ? (
              <QRCodeSVG
                value={active.address}
                size={168}
                level="M"
                marginSize={0}
                bgColor="#ffffff"
                fgColor="#09090b"
                title={`Deposit ${NETWORK_CODE[network]}`}
              />
            ) : (
              <div className="grid h-[168px] w-[168px] place-items-center text-[12px] text-zinc-400">
                No address
              </div>
            )}
          </div>

          <div className="w-full text-center">
            <p className="text-[11px] text-zinc-500">
              {NETWORK_CODE[network]} · {NETWORK_CHAIN[network]} deposit address
            </p>
            <p className="mt-2 break-all font-mono text-[13px] leading-relaxed text-white">
              {active?.address
                ? truncateAddress(active.address)
                : "Not assigned"}
            </p>
            {active?.address && (
              <p className="mt-1 break-all font-mono text-[10px] text-zinc-600">
                {active.address}
              </p>
            )}
            <p className="mt-2 text-[12px] text-zinc-500">
              On-chain:{" "}
              <span className="font-mono text-white">
                {formatUsdt(active?.onChain ?? 0)}
              </span>
              {network === "trc20" && (
                <>
                  {" · "}
                  TRX:{" "}
                  <span className="font-mono text-rose-300">
                    {fmtNum(onChainTrx, 4)}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 sm:flex-row">
            {active?.address ? (
              <CopyBtn value={active.address} />
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-indigo-500/40 text-[13px] font-semibold text-white/60"
              >
                No address
              </button>
            )}
            {active?.explorer && (
              <a
                href={active.explorer}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-white/[0.1] px-4 text-[13px] font-medium text-zinc-300 transition hover:bg-white/[0.05]"
              >
                <ExternalLink size={15} />
                Explorer
              </a>
            )}
          </div>
        </div>

        {!depositStatus && (
          <p className="mt-3 text-center text-xs text-amber-300/90">
            Live deposit status unavailable — check deposit log below.
          </p>
        )}
      </div>
    </section>
  );
}
