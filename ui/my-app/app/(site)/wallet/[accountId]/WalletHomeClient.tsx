"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChartCandlestick,
  Coins,
  CreditCard,
  RefreshCw,
  X,
} from "lucide-react";
import {
  fetchBitpinFxBoard,
  formatToman,
  type FxBoard,
} from "@/lib/wallet-toman";
import { api } from "@/lib/api-client";
import {
  fetchDepositStatus,
  type DepositNetwork,
  type DepositStatus,
} from "./actions";

type Props = {
  accountId: number;
  accountLabel?: string;
  initial: { data?: DepositStatus; error?: string };
};

const NETWORK_ORDER: DepositNetwork[] = [
  "trc20",
  "bep20",
  "erc20",
  "polygon",
  "arbitrum",
  "base",
  "solana",
];

const NETWORK_META: Record<DepositNetwork, { code: string; chain: string }> = {
  trc20: { code: "TRC20", chain: "TRON" },
  bep20: { code: "BEP20", chain: "BNB Smart Chain" },
  erc20: { code: "ERC20", chain: "Ethereum" },
  polygon: { code: "Polygon", chain: "Polygon PoS" },
  arbitrum: { code: "Arbitrum", chain: "Arbitrum One" },
  base: { code: "Base", chain: "Base" },
  solana: { code: "SOL", chain: "Solana" },
};

function formatUsdt(n: number) {
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
}

function formatFx(n: number) {
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

const SPOT_ASSET_META: Record<
  string,
  { label: string; chip: string; accent: string }
> = {
  BTC: { label: "بیت‌کوین", chip: "bg-[#F7931A]", accent: "text-amber-300" },
  ETH: { label: "اتریوم", chip: "bg-[#627EEA]", accent: "text-indigo-300" },
  SOL: { label: "سولانا", chip: "bg-[#9945FF]", accent: "text-violet-300" },
  XRP: { label: "ریپل", chip: "bg-zinc-700", accent: "text-zinc-200" },
  TRX: { label: "ترون", chip: "bg-[#FF0013]", accent: "text-rose-300" },
};

const SPOT_ASSET_ORDER = ["BTC", "ETH", "SOL", "XRP", "TRX"] as const;

export default function WalletHomeClient({
  accountId,
  accountLabel,
  initial,
}: Props) {
  const [status, setStatus] = useState<DepositStatus | null>(
    initial.data ?? null,
  );
  const [fx, setFx] = useState<FxBoard | null>(null);
  const [spotPrices, setSpotPrices] = useState<Record<string, number>>({});
  const [chargeOpen, setChargeOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [loading, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(initial.error ?? null);
  const [success, setSuccess] = useState<string | null>(null);
  const firstBalances = useRef<Partial<Record<DepositNetwork, number>>>({});

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!initial.data?.networks) return;
    for (const n of initial.data.networks) {
      firstBalances.current[n.network] = Number(n.onChainUsdt ?? 0);
    }
  }, [initial.data]);

  const tradingBalance = Number(status?.accountBalance ?? 0);
  const eurBal = Number(status?.balanceEur ?? 0);
  const gbpBal = Number(status?.balanceGbp ?? 0);
  const ethBal = Number(status?.balanceEth ?? 0);
  const btcBal = Number(status?.balanceBtc ?? 0);
  const goldBal = Number(status?.balanceGold ?? 0);
  const spotHoldings = status?.spotHoldings ?? [];
  const spotByAsset = Object.fromEntries(
    spotHoldings.map((h) => [h.asset.toUpperCase(), Number(h.amount) || 0]),
  );
  const spotUsdtValue = SPOT_ASSET_ORDER.reduce((sum, asset) => {
    const amt = spotByAsset[asset] ?? 0;
    const px = spotPrices[asset] ?? 0;
    return sum + (amt > 0 && px > 0 ? amt * px : 0);
  }, 0);
  const totalUsdt =
    tradingBalance +
    eurBal * (fx?.eur?.usd && fx.eur.usd > 0 ? fx.eur.usd : 1.15) +
    gbpBal * (fx?.gbp?.usd && fx.gbp.usd > 0 ? fx.gbp.usd : 1.34) +
    spotUsdtValue;

  const loadFx = useCallback(async () => {
    try {
      setFx(await fetchBitpinFxBoard());
    } catch {
      /* keep last / show 0 */
    }
  }, []);

  const loadSpotPrices = useCallback(async () => {
    try {
      const res = await api.get<{
        tickers?: Array<{ symbol?: string; last?: number }>;
      }>("/toobit/market/tickers");
      const next: Record<string, number> = {};
      for (const t of res.data?.tickers ?? []) {
        const sym = String(t.symbol ?? "").toUpperCase();
        for (const asset of SPOT_ASSET_ORDER) {
          if (sym === `${asset}USDT`) {
            const last = Number(t.last);
            if (last > 0) next[asset] = last;
          }
        }
      }
      if (Object.keys(next).length) setSpotPrices(next);
    } catch {
      /* ignore */
    }
  }, []);

  const load = useCallback(async () => {
    setError(null);
    const [result] = await Promise.all([
      fetchDepositStatus(accountId),
      loadFx(),
      loadSpotPrices(),
    ]);
    if (result.error) {
      setError(result.error);
      return;
    }
    if (result.data) {
      setStatus(result.data);
      for (const n of result.data.networks) {
        const prev = firstBalances.current[n.network];
        const cur = Number(n.onChainUsdt ?? 0);
        if (prev == null) {
          firstBalances.current[n.network] = cur;
        } else if (cur > prev) {
          setSuccess(`واریز روی ${n.label} شناسایی شد.`);
          firstBalances.current[n.network] = cur;
        }
      }
    }
  }, [accountId, loadFx, loadSpotPrices]);

  useEffect(() => {
    void loadFx();
    void loadSpotPrices();
  }, [loadFx, loadSpotPrices]);

  useEffect(() => {
    const interval = setInterval(() => startRefresh(load), 15_000);
    return () => clearInterval(interval);
  }, [load, startRefresh]);

  useEffect(() => {
    if (!chargeOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setChargeOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [chargeOpen]);

  const tabs = status?.networks?.length
    ? NETWORK_ORDER.filter((id) =>
        status.networks.some((n) => n.network === id),
      )
    : NETWORK_ORDER;

  const actions = [
    {
      id: "receive",
      label: "شارژ حساب",
      icon: ArrowDownLeft,
      onClick: () => setChargeOpen(true),
    },
    {
      id: "send",
      label: "ارسال",
      icon: ArrowUpRight,
      href: "/withdraw",
    },
    {
      id: "trade",
      label: "معامله",
      icon: ChartCandlestick,
      href: "/futures",
    },
    {
      id: "refresh",
      label: "بروزرسانی",
      icon: RefreshCw,
      onClick: () => startRefresh(load),
      spinning: loading,
    },
  ] as const;

  const chargeModal =
    mounted &&
    chargeOpen &&
    createPortal(
      <div
        className="fixed inset-0 z-[220] flex items-end justify-center bg-[#09090b]/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={() => setChargeOpen(false)}
        role="presentation"
      >
        <div
          className="relative w-full max-w-md rounded-t-3xl border border-white/[0.1] bg-[#121214] p-5 shadow-floating sm:rounded-3xl sm:p-6"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="charge-title"
          dir="rtl"
        >
          <button
            type="button"
            onClick={() => setChargeOpen(false)}
            className="absolute end-3 top-3 grid h-8 w-8 place-items-center rounded-full text-zinc-500 transition hover:bg-white/[0.06] hover:text-white"
            aria-label="Close"
          >
            <X size={16} />
          </button>

          <div className="pe-8">
            <p
              id="charge-title"
              className="text-[16px] font-semibold text-white"
            >
              دریافت · شارژ حساب
            </p>
            <p className="mt-1 text-[13px] text-zinc-500">
              روش شارژ را انتخاب کنید
            </p>
          </div>

          <div className="mt-6 space-y-3">
            <Link
              href="/wallet/charge-toman"
              onClick={() => setChargeOpen(false)}
              className="flex w-full items-center gap-3.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-4 text-start transition hover:border-brand-500/35 hover:bg-brand-500/10"
            >
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-500/15 text-brand-400">
                <CreditCard size={22} strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-white">
                  شارژ تومانی با درگاه
                </span>
                <span className="mt-0.5 block text-[12px] text-zinc-500">
                  تتر · یورو · پوند — زرین‌پال
                </span>
              </span>
            </Link>

            <Link
              href="/wallet/charge-crypto"
              onClick={() => setChargeOpen(false)}
              className="flex w-full items-center gap-3.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-4 text-start transition hover:border-brand-500/35 hover:bg-brand-500/10"
            >
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-amber-500/15 text-amber-400">
                <Coins size={22} strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-white">
                  شارژ با رمزارز
                </span>
                <span className="mt-0.5 block text-[12px] text-zinc-500">
                  واریز USDT روی TRC20 / BEP20 / ERC20
                </span>
              </span>
            </Link>
          </div>
        </div>
      </div>,
      document.body,
    );

  return (
    <div className="min-h-full bg-[#09090b] text-zinc-200" dir="rtl">
      {chargeModal}
      <div className="mx-auto w-full max-w-lg px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        <div className="mb-8 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-400">
              CELORAX Wallet
            </p>
            <p className="mt-1 text-[13px] text-zinc-500">
              {accountLabel?.trim() || "حساب معاملاتی"}
            </p>
          </div>
          <Link
            href="/wallet/log"
            className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-[12px] font-medium text-zinc-400 transition hover:border-brand-500/40 hover:text-brand-400"
          >
            لاگ حساب
          </Link>
        </div>

        {error && (
          <div className="mb-5 rounded-2xl border border-loss-500/30 bg-loss-500/10 px-4 py-3 text-[13px] text-loss-500">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-5 rounded-2xl border border-brand-500/30 bg-brand-500/10 px-4 py-3 text-[13px] text-brand-400">
            {success}
          </div>
        )}

        <section className="text-center">
          <p className="text-[12px] font-medium tracking-wide text-zinc-500">
            موجودی کل (معادل USDT)
          </p>
          <p className="mt-2 font-[family-name:var(--font-display)] text-[clamp(2.4rem,10vw,3.25rem)] font-semibold leading-none tracking-tight text-white tabular-nums">
            {status ? formatUsdt(totalUsdt) : "—"}
          </p>
          <p className="mt-2 text-[14px] text-zinc-500">USDT</p>
          <p className="mt-3 text-[11px] text-zinc-600">
            تتر {formatUsdt(tradingBalance)}
            {" · "}
            یورو {formatFx(eurBal)}
            {" · "}
            پوند {formatFx(gbpBal)}
            {" · "}
            ETH {formatUsdt(ethBal)}
            {" · "}
            BTC {formatUsdt(btcBal)}
            {" · "}
            GOLD {formatUsdt(goldBal)}
          </p>
        </section>

        <div className="mt-10 grid grid-cols-4 gap-2">
          {actions.map((a) => {
            const Icon = a.icon;
            const className =
              "flex flex-col items-center gap-2 rounded-2xl px-1 py-2 transition hover:bg-white/[0.04]";
            const body = (
              <>
                <span className="grid h-12 w-12 place-items-center rounded-full border border-white/[0.08] bg-white/[0.05] text-brand-400 transition group-hover:border-brand-500/35 group-hover:bg-brand-500/10">
                  <Icon
                    size={20}
                    strokeWidth={1.75}
                    className={
                      "spinning" in a && a.spinning ? "animate-spin" : ""
                    }
                  />
                </span>
                <span className="text-[11px] font-medium text-zinc-400">
                  {a.label}
                </span>
              </>
            );
            if ("href" in a && a.href) {
              return (
                <Link key={a.id} href={a.href} className={`group ${className}`}>
                  {body}
                </Link>
              );
            }
            return (
              <button
                key={a.id}
                type="button"
                onClick={"onClick" in a ? a.onClick : undefined}
                className={`group ${className}`}
              >
                {body}
              </button>
            );
          })}
        </div>

        <section className="mt-10">
          <div className="mb-3 flex items-end justify-between">
            <h2 className="text-[13px] font-semibold tracking-wide text-white">
              دارایی‌ها
            </h2>
            <span className="text-[11px] text-zinc-600">
              Fiat · Spot crypto
            </span>
          </div>

          <ul className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02]">
            <li>
              <Link
                href="/wallet/charge-toman"
                className="flex w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-white/[0.03]"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#26A17B] text-[9px] font-bold tracking-wide text-white">
                  USDT
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-white">
                    تتر
                  </span>
                  <span className="block text-[11px] text-zinc-500">
                    موجودی معاملاتی
                    {fx?.usdt
                      ? ` · نرخ ۱ USDT = ${formatToman(fx.usdt.toman)} تومان`
                      : ""}
                  </span>
                </span>
                <span className="text-end">
                  <span className="block font-mono text-[14px] font-semibold tabular-nums text-white">
                    {status ? formatUsdt(tradingBalance) : "0.00"}
                  </span>
                  <span className="block text-[10px] text-zinc-600">
                    USDT
                    {fx?.usdt && tradingBalance > 0
                      ? ` · ≈ ${formatToman(Math.round(tradingBalance * fx.usdt.toman))} ت`
                      : ""}
                  </span>
                </span>
              </Link>
            </li>

            <li>
              <Link
                href="/wallet/charge-toman"
                className="flex w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-white/[0.03]"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sky-700 text-[9px] font-bold tracking-wide text-white">
                  EUR
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-white">
                    یورو
                  </span>
                  <span className="block text-[11px] text-zinc-500">
                    ولت یورو
                    {fx?.eur
                      ? ` · نرخ ۱ EUR = ${formatToman(fx.eur.toman)} تومان`
                      : ""}
                  </span>
                </span>
                <span className="text-end">
                  <span className="block font-mono text-[14px] font-semibold tabular-nums text-sky-300">
                    {formatFx(eurBal)}
                  </span>
                  <span className="block text-[10px] text-zinc-600">EUR</span>
                </span>
              </Link>
            </li>

            <li>
              <Link
                href="/wallet/charge-toman"
                className="flex w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-white/[0.03]"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-700 text-[9px] font-bold tracking-wide text-white">
                  GBP
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-white">
                    پوند
                  </span>
                  <span className="block text-[11px] text-zinc-500">
                    ولت پوند
                    {fx?.gbp
                      ? ` · نرخ ۱ GBP = ${formatToman(fx.gbp.toman)} تومان`
                      : ""}
                  </span>
                </span>
                <span className="text-end">
                  <span className="block font-mono text-[14px] font-semibold tabular-nums text-violet-300">
                    {formatFx(gbpBal)}
                  </span>
                  <span className="block text-[10px] text-zinc-600">GBP</span>
                </span>
              </Link>
            </li>

            {SPOT_ASSET_ORDER.map((asset) => {
              const meta = SPOT_ASSET_META[asset] ?? {
                label: asset,
                chip: "bg-zinc-700",
                accent: "text-zinc-200",
              };
              const amount = spotByAsset[asset] ?? 0;
              const px = spotPrices[asset];
              return (
                <li key={`spot-${asset}`}>
                  <Link
                    href="/spot"
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-white/[0.03]"
                  >
                    <span
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-[9px] font-bold tracking-wide text-white ${meta.chip}`}
                    >
                      {asset}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold text-white">
                        {meta.label}
                      </span>
                      <span className="block text-[11px] text-zinc-500">
                        اسپات
                        {px
                          ? ` · ${px.toLocaleString(undefined, { maximumFractionDigits: 4 })} USDT`
                          : ""}
                      </span>
                    </span>
                    <span className="text-end">
                      <span
                        className={`block font-mono text-[14px] font-semibold tabular-nums ${meta.accent}`}
                      >
                        {formatUsdt(amount)}
                      </span>
                      <span className="block text-[10px] text-zinc-600">
                        {asset}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}

            {tabs.map((id) => {
              const row = status?.networks.find((n) => n.network === id);
              const m = NETWORK_META[id];
              const onChain = Number(row?.onChainUsdt ?? 0);
              return (
                <li key={id}>
                  <Link
                    href="/wallet/charge-crypto"
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-white/[0.03]"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/[0.08] bg-white/[0.04] text-[10px] font-bold text-zinc-300">
                      {m.code.slice(0, 3)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold text-white">
                        USDT · {m.code}
                      </span>
                      <span className="block text-[11px] text-zinc-500">
                        {m.chain} · آن‌چین
                      </span>
                    </span>
                    <span className="text-end">
                      <span className="block font-mono text-[14px] font-semibold tabular-nums text-white">
                        {formatUsdt(onChain)}
                      </span>
                      <span className="block text-[10px] text-zinc-600">
                        On-chain
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <p className="mt-8 text-center text-[12px] text-zinc-600">
          خرید اسپات (مثل TRX) در دارایی‌ها دیده می‌شود. موجودی کل معادل USDT است.
        </p>
      </div>
    </div>
  );
}
