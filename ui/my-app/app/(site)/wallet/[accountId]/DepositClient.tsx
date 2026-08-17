"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  RefreshCw,
  X,
} from "lucide-react";
import {
  fetchDepositStatus,
  type DepositNetwork,
  type DepositStatus,
  type NetworkDepositStatus,
} from "./actions";

type Props = {
  accountId: number;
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

const NETWORK_META: Record<
  DepositNetwork,
  { code: string; chain: string; hint: string; fee: string; feeNote: string; tone: string }
> = {
  trc20: {
    code: "TRC20",
    chain: "TRON",
    fee: "~1–2 USDT",
    feeNote: "TRON network fee (approx.)",
    hint: "فقط USDT روی شبکه TRON بفرستید. شبکه اشتباه قابل برگشت نیست.",
    tone: "#ef4444",
  },
  bep20: {
    code: "BEP20",
    chain: "BNB Smart Chain",
    fee: "~0.05–0.30 USD",
    feeNote: "BSC gas paid in BNB",
    hint: "فقط USDT روی شبکه BSC (BEP20) بفرستید. شبکه اشتباه قابل برگشت نیست.",
    tone: "#f59e0b",
  },
  erc20: {
    code: "ERC20",
    chain: "Ethereum",
    fee: "~3–25+ USD",
    feeNote: "Ethereum gas paid in ETH",
    hint: "فقط USDT روی شبکه Ethereum بفرستید. کارمزد گاز ETH لازم است.",
    tone: "#627eea",
  },
  polygon: {
    code: "Polygon",
    chain: "Polygon PoS",
    fee: "~0.01–0.05 USD",
    feeNote: "Polygon gas paid in POL/MATIC",
    hint: "فقط USDT روی شبکه Polygon بفرستید. شبکه اشتباه قابل برگشت نیست.",
    tone: "#8247e5",
  },
  arbitrum: {
    code: "Arbitrum",
    chain: "Arbitrum One",
    fee: "~0.05–0.50 USD",
    feeNote: "Arbitrum gas paid in ETH",
    hint: "فقط USDT روی شبکه Arbitrum بفرستید. شبکه اشتباه قابل برگشت نیست.",
    tone: "#28a0f0",
  },
  base: {
    code: "Base",
    chain: "Base",
    fee: "~0.01–0.20 USD",
    feeNote: "Base gas paid in ETH",
    hint: "فقط USDT روی شبکه Base بفرستید. شبکه اشتباه قابل برگشت نیست.",
    tone: "#0052ff",
  },
  solana: {
    code: "SOL",
    chain: "Solana",
    fee: "~0.00001 SOL",
    feeNote: "Solana network fee",
    hint: "فقط USDT/SOL روی شبکه Solana بفرستید. شبکه اشتباه قابل برگشت نیست.",
    tone: "#9945ff",
  },
};

function formatUsdt(n: number) {
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 6,
  });
}

function shortAddr(addr: string) {
  if (addr.length < 16) return addr;
  return `${addr.slice(0, 8)}…${addr.slice(-6)}`;
}

export default function DepositClient({ accountId, initial }: Props) {
  const [status, setStatus] = useState<DepositStatus | null>(initial.data ?? null);
  const [network, setNetwork] = useState<DepositNetwork>("trc20");
  const [copied, setCopied] = useState(false);
  const [loading, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(initial.error ?? null);
  const [success, setSuccess] = useState<string | null>(null);
  const [receiveOpen, setReceiveOpen] = useState(true);
  const firstBalances = useRef<Partial<Record<DepositNetwork, number>>>({});
  const receiveRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!initial.data?.networks) return;
    for (const n of initial.data.networks) {
      firstBalances.current[n.network] = Number(n.onChainUsdt ?? 0);
    }
  }, [initial.data]);

  const active: NetworkDepositStatus | null = useMemo(() => {
    const list = status?.networks ?? [];
    return list.find((n) => n.network === network) ?? list[0] ?? null;
  }, [status, network]);

  const meta = NETWORK_META[network];
  const balance = Number(status?.accountBalance ?? 0);

  const load = useCallback(async () => {
    setError(null);
    const result = await fetchDepositStatus(accountId);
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
          setSuccess(`واریز روی ${n.label} شناسایی شد. موجودی حساب به‌روز شد.`);
          firstBalances.current[n.network] = cur;
        }
      }
    }
  }, [accountId]);

  useEffect(() => {
    const interval = setInterval(() => startRefresh(load), 15_000);
    return () => clearInterval(interval);
  }, [load, startRefresh]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const copyAddress = async () => {
    if (!active?.address) return;
    await navigator.clipboard.writeText(active.address);
    setCopied(true);
  };

  const openReceive = (net?: DepositNetwork) => {
    if (net) setNetwork(net);
    setReceiveOpen(true);
    requestAnimationFrame(() => {
      receiveRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const tabs = status?.networks?.length
    ? NETWORK_ORDER.filter((id) => status.networks.some((n) => n.network === id))
    : NETWORK_ORDER;

  const actions = [
    {
      id: "receive",
      label: "دریافت",
      icon: ArrowDownLeft,
      onClick: () => openReceive(),
      tone: "brand" as const,
    },
    {
      id: "send",
      label: "ارسال",
      icon: ArrowUpRight,
      href: "/withdraw",
      tone: "neutral" as const,
    },
    {
      id: "trade",
      label: "معامله",
      icon: ArrowLeftRight,
      href: "/futures",
      tone: "neutral" as const,
    },
    {
      id: "refresh",
      label: "بروزرسانی",
      icon: RefreshCw,
      onClick: () => startRefresh(load),
      tone: "neutral" as const,
      spin: loading,
    },
  ];

  return (
    <div className="min-h-full bg-[#09090b] text-zinc-200" dir="rtl">
      <div className="mx-auto w-full max-w-lg px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        {/* Top bar */}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-400">
              CELORAX Wallet
            </p>
            <p className="mt-0.5 text-[12px] text-zinc-500">
              حساب #{accountId}
            </p>
          </div>
          <Link
            href="/futures"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 text-[12px] font-medium text-zinc-300 transition hover:border-white/16 hover:text-white"
          >
            میز معامله
          </Link>
        </div>

        {error && (
          <div className="mb-5 rounded-2xl border border-loss-500/30 bg-loss-500/10 px-4 py-3 text-sm text-loss-500">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-5 rounded-2xl border border-brand-500/30 bg-brand-500/10 px-4 py-3 text-sm text-brand-300">
            {success}
          </div>
        )}

        {/* Hero balance — Trust Wallet style */}
        <section className="relative overflow-hidden rounded-[28px] border border-white/[0.06] bg-[#0c0c0e] px-6 pb-7 pt-8 text-center">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_50%_0%,rgba(4,172,121,0.16),transparent_60%)]"
            aria-hidden
          />
          <p className="relative text-[12px] font-medium text-zinc-500">
            موجودی کل
          </p>
          <p className="relative mt-2 font-[family-name:var(--font-display)] text-[clamp(2.4rem,10vw,3.25rem)] font-semibold leading-none tracking-tight text-white tabular-nums">
            {status ? formatUsdt(balance) : "—"}
          </p>
          <p className="relative mt-2 text-[13px] font-medium text-zinc-400">
            USDT
          </p>

          {/* Quick actions */}
          <div className="relative mt-8 flex items-start justify-center gap-5 sm:gap-7">
            {actions.map((a) => {
              const Icon = a.icon;
              const className = `group flex w-[4.25rem] flex-col items-center gap-2`;
              const btn = (
                <>
                  <span
                    className={`grid h-14 w-14 place-items-center rounded-full transition ${
                      a.tone === "brand"
                        ? "bg-brand-500 text-[#09090b] shadow-[0_0_24px_-6px_rgb(4_172_121_/_0.55)] hover:bg-brand-400"
                        : "border border-white/[0.1] bg-white/[0.05] text-white hover:border-white/20 hover:bg-white/[0.09]"
                    }`}
                  >
                    <Icon
                      size={22}
                      strokeWidth={2}
                      className={a.spin ? "animate-spin" : undefined}
                    />
                  </span>
                  <span className="text-[11px] font-medium text-zinc-400 group-hover:text-zinc-200">
                    {a.label}
                  </span>
                </>
              );
              if (a.href) {
                return (
                  <Link key={a.id} href={a.href} className={className}>
                    {btn}
                  </Link>
                );
              }
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={a.onClick}
                  className={className}
                >
                  {btn}
                </button>
              );
            })}
          </div>
        </section>

        {/* Assets list */}
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between px-1">
            <h2 className="text-[13px] font-semibold tracking-wide text-white">
              دارایی‌ها
            </h2>
            <span className="text-[11px] text-zinc-600">
              {tabs.length + 1} مورد
            </span>
          </div>

          <ul className="overflow-hidden rounded-[22px] border border-white/[0.06] bg-[#0c0c0e]">
            <li>
              <button
                type="button"
                onClick={() => openReceive("trc20")}
                className="flex w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-white/[0.03]"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#26a17b] text-[11px] font-bold text-white">
                  ₮
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold text-white">
                    USDT
                  </span>
                  <span className="block text-[11px] text-zinc-500">
                    موجودی معاملاتی
                  </span>
                </span>
                <span className="text-end">
                  <span className="block font-mono text-[14px] font-semibold tabular-nums text-white">
                    {status ? formatUsdt(balance) : "—"}
                  </span>
                  <span className="block text-[10px] text-zinc-600">USDT</span>
                </span>
              </button>
            </li>

            {tabs.map((id) => {
              const row = status?.networks.find((n) => n.network === id);
              const m = NETWORK_META[id];
              const onChain = Number(row?.onChainUsdt ?? 0);
              return (
                <li key={id} className="border-t border-white/[0.04]">
                  <button
                    type="button"
                    onClick={() => openReceive(id)}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-start transition hover:bg-white/[0.03]"
                  >
                    <span className="relative grid h-11 w-11 shrink-0 place-items-center">
                      <span className="grid h-11 w-11 place-items-center rounded-full bg-[#26a17b]/90 text-[10px] font-bold text-white">
                        ₮
                      </span>
                      <span
                        className="absolute -bottom-0.5 -end-0.5 grid h-4 w-4 place-items-center rounded-full text-[7px] font-bold text-[#09090b] ring-2 ring-[#0c0c0e]"
                        style={{ backgroundColor: m.tone }}
                      >
                        {m.code.slice(0, 1)}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold text-white">
                        USDT
                      </span>
                      <span className="block text-[11px] text-zinc-500">
                        {m.code} · {m.chain}
                      </span>
                    </span>
                    <span className="text-end">
                      <span className="block font-mono text-[14px] font-semibold tabular-nums text-white">
                        {formatUsdt(onChain)}
                      </span>
                      <span className="block text-[10px] text-zinc-600">
                        آن‌چین
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Receive sheet */}
        <section ref={receiveRef} className="mt-6 scroll-mt-20">
          <button
            type="button"
            onClick={() => setReceiveOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-[22px] border border-white/[0.06] bg-[#0c0c0e] px-4 py-3.5 transition hover:bg-white/[0.03]"
          >
            <span className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-500/15 text-brand-400">
                <ArrowDownLeft size={18} />
              </span>
              <span>
                <span className="block text-[14px] font-semibold text-white">
                  دریافت USDT
                </span>
                <span className="block text-[11px] text-zinc-500">
                  شبکه · QR · کپی آدرس
                </span>
              </span>
            </span>
            {receiveOpen ? (
              <X size={18} className="text-zinc-500" />
            ) : (
              <ChevronDown size={18} className="text-zinc-500" />
            )}
          </button>

          {receiveOpen && (
            <div className="mt-3 overflow-hidden rounded-[22px] border border-white/[0.06] bg-[#0c0c0e] p-4 sm:p-5">
              {/* Network chips */}
              <div className="flex flex-wrap gap-2">
                {tabs.map((id) => {
                  const m = NETWORK_META[id];
                  const on = network === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setNetwork(id)}
                      className={`rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition ${
                        on
                          ? "bg-brand-500 text-[#09090b]"
                          : "border border-white/[0.1] bg-white/[0.03] text-zinc-400 hover:text-white"
                      }`}
                    >
                      {m.code}
                    </button>
                  );
                })}
              </div>

              <p className="mt-4 text-[12px] leading-relaxed text-zinc-500">
                {meta.hint}
              </p>
              <p className="mt-2 text-[11px] text-zinc-600">
                کارمزد شبکه ({meta.code}): {meta.fee} · {meta.feeNote}
              </p>

              <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row sm:items-start">
                <div className="flex shrink-0 flex-col items-center gap-2 rounded-2xl bg-white p-3">
                  {active?.address ? (
                    <QRCodeSVG
                      value={active.address}
                      size={148}
                      level="M"
                      marginSize={0}
                      bgColor="#ffffff"
                      fgColor="#0a0a0a"
                      title={`Deposit ${meta.code}`}
                    />
                  ) : (
                    <div className="flex h-[148px] w-[148px] items-center justify-center rounded-lg bg-zinc-100 text-[11px] text-zinc-400">
                      …
                    </div>
                  )}
                  <p className="text-[10px] font-medium text-neutral-600">
                    اسکن · {meta.code}
                  </p>
                </div>

                <div className="min-w-0 flex-1 space-y-3">
                  <div>
                    <p className="text-[11px] font-medium text-zinc-500">
                      آدرس واریز
                    </p>
                    <p
                      className="mt-1.5 break-all font-mono text-[13px] leading-relaxed text-white"
                      dir="ltr"
                    >
                      {active?.address ?? "در حال ساخت آدرس…"}
                    </p>
                    {active?.address && (
                      <p className="mt-1 font-mono text-[11px] text-zinc-600" dir="ltr">
                        {shortAddr(active.address)}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={copyAddress}
                      disabled={!active?.address}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-500 text-[13px] font-semibold text-[#09090b] transition hover:bg-brand-400 disabled:opacity-50"
                    >
                      {copied ? <Check size={16} /> : <Copy size={16} />}
                      {copied ? "کپی شد" : "کپی آدرس"}
                    </button>
                    <button
                      type="button"
                      onClick={() => startRefresh(load)}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-white/[0.04] text-[13px] font-semibold text-white transition hover:bg-white/[0.08]"
                    >
                      <RefreshCw
                        size={15}
                        className={loading ? "animate-spin" : undefined}
                      />
                      بررسی موجودی
                    </button>
                  </div>

                  {active?.explorerUrl && (
                    <a
                      href={active.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-[12px] font-medium text-brand-400 transition hover:text-brand-300"
                    >
                      <ExternalLink size={13} />
                      مشاهده در Explorer
                    </a>
                  )}
                </div>
              </div>

              <ol className="mt-6 space-y-2 border-t border-white/[0.06] pt-4 text-[12px] leading-relaxed text-zinc-500">
                <li>۱. شبکه {meta.code} را در کیف‌پول مبدأ انتخاب کنید.</li>
                <li>۲. فقط USDT بفرستید — توکن دیگر پشتیبانی نمی‌شود.</li>
                <li>۳. بعد از تأیید زنجیره، موجودی معاملاتی به‌روز می‌شود.</li>
              </ol>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
