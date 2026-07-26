"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ArrowLeft, Check, Copy, ExternalLink, RefreshCw, Wallet } from "lucide-react";
import { Button } from "@/components/ui";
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

const NETWORK_ORDER: DepositNetwork[] = ["trc20", "bep20", "erc20"];

const NETWORK_META: Record<
  DepositNetwork,
  {
    code: string;
    chain: string;
    hint: string;
    /** Approximate sender network fee (not a platform fee). */
    fee: string;
    feeNote: string;
  }
> = {
  trc20: {
    code: "TRC20",
    chain: "TRON",
    fee: "~۱–۲ USDT",
    feeNote: "کارمزد شبکه TRON (تقریبی؛ وابسته به انرژی/پهنای‌باند کیف‌پول)",
    hint: "فقط USDT روی شبکه TRON بفرستید. شبکه اشتباه قابل برگشت نیست.",
  },
  bep20: {
    code: "BEP20",
    chain: "BNB Smart Chain",
    fee: "~۰٫۰۵–۰٫۳۰ USD",
    feeNote: "کارمزد گاز BSC با BNB پرداخت می‌شود (تقریبی)",
    hint: "فقط USDT روی شبکه BSC (BEP20) بفرستید. شبکه اشتباه قابل برگشت نیست.",
  },
  erc20: {
    code: "ERC20",
    chain: "Ethereum",
    fee: "~۳–۲۵+ USD",
    feeNote: "کارمزد گاز Ethereum با ETH پرداخت می‌شود (متغیر با شلوغی شبکه)",
    hint: "فقط USDT روی شبکه Ethereum بفرستید. کارمزد گاز ETH لازم است.",
  },
};

function formatUsdt(n: number) {
  return n.toLocaleString(undefined, { maximumFractionDigits: 6 });
}

export default function DepositClient({ accountId, initial }: Props) {
  const [status, setStatus] = useState<DepositStatus | null>(initial.data ?? null);
  const [network, setNetwork] = useState<DepositNetwork>("trc20");
  const [copied, setCopied] = useState(false);
  const [loading, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(initial.error ?? null);
  const [success, setSuccess] = useState<string | null>(null);
  const firstBalances = useRef<Partial<Record<DepositNetwork, number>>>({});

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
    const interval = setInterval(() => startRefresh(load), 15000);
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

  const tabs = status?.networks?.length
    ? NETWORK_ORDER.filter((id) => status.networks.some((n) => n.network === id))
    : NETWORK_ORDER;

  return (
    <div
      className="min-h-full bg-background"
      dir="rtl"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        {/* Header */}
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4 sm:mb-8">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-400">
              Deposit · Account #{accountId}
            </p>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              شارژ حساب واقعی
            </h1>
            <p className="mt-1 max-w-xl text-sm text-muted">
              شبکه را انتخاب کنید، QR را اسکن کنید یا آدرس را کپی کنید؛ فقط USDT همان شبکه را بفرستید.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => startRefresh(load)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs font-medium text-muted transition hover:bg-surface-sunken hover:text-foreground"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              بروزرسانی
            </button>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3 py-2 text-xs font-semibold text-background transition hover:opacity-90"
            >
              <ArrowLeft size={14} />
              معامله
            </Link>
          </div>
        </header>

        {error && (
          <div className="mb-5 rounded-xl border border-loss-500/30 bg-loss-500/10 px-4 py-3 text-sm text-loss-500">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-5 rounded-xl border border-profit-500/30 bg-profit-500/10 px-4 py-3 text-sm text-profit-500">
            {success}
          </div>
        )}

        {/* Desktop: 2 columns | Mobile: stack */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-6">
          {/* Left — balances + how-to */}
          <aside className="flex flex-col gap-5 lg:col-span-4">
            <section className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6">
              <div className="mb-4 flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500/15 text-brand-400">
                  <Wallet size={18} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">موجودی</p>
                  <p className="text-[11px] text-muted">حساب معاملاتی</p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="rounded-xl bg-surface-sunken px-4 py-3.5">
                  <p className="text-[11px] text-muted">قابل معامله</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                    {status ? formatUsdt(Number(status.accountBalance)) : "—"}
                    <span className="ms-1.5 text-sm font-medium text-muted">USDT</span>
                  </p>
                </div>
                <div className="rounded-xl bg-surface-sunken px-4 py-3.5">
                  <p className="text-[11px] text-muted">
                    آن‌چین · {meta.code}
                  </p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                    {active ? formatUsdt(Number(active.onChainUsdt)) : "—"}
                    <span className="ms-1.5 text-sm font-medium text-muted">USDT</span>
                  </p>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6">
              <p className="text-sm font-semibold text-foreground">راهنما</p>
              <ol className="mt-3 space-y-2.5 text-sm leading-relaxed text-muted">
                <li className="flex gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-[10px] font-bold text-brand-300">
                    1
                  </span>
                  شبکه TRC20 / BEP20 / ERC20 را انتخاب کنید.
                </li>
                <li className="flex gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-[10px] font-bold text-brand-300">
                    2
                  </span>
                  آدرس را اسکن یا کپی کنید و فقط USDT همان شبکه را بفرستید.
                </li>
                <li className="flex gap-2">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-500/20 text-[10px] font-bold text-brand-300">
                    3
                  </span>
                  بعد از تأیید زنجیره، موجودی خودکار افزایش می‌یابد.
                </li>
              </ol>
            </section>
          </aside>

          {/* Right — deposit wire form */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6 lg:col-span-8 lg:p-7">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">فرم واریز</h2>
                <p className="mt-0.5 text-xs text-muted">ارز و شبکه را مشخص کنید</p>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-border-subtle bg-surface-sunken px-3 py-1.5 text-xs">
                <span className="text-muted">ارز</span>
                <span className="font-semibold text-foreground">USDT</span>
                <span className="text-border-subtle">|</span>
                <span className="text-muted">شبکه</span>
                <span className="font-semibold text-brand-300">{meta.code}</span>
              </div>
            </div>

            {/* Network picker */}
            <div className="mb-5 grid grid-cols-3 gap-2 sm:gap-3">
              {tabs.map((id) => {
                const row = status?.networks.find((n) => n.network === id);
                const selected = network === id;
                const m = NETWORK_META[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setNetwork(id)}
                    className={`rounded-xl border px-2 py-3 text-center transition sm:px-3 sm:py-3.5 ${
                      selected
                        ? "border-brand-500/50 bg-brand-500/15 shadow-[0_0_0_1px_rgb(4_172_121_/_0.2)]"
                        : "border-border-subtle bg-surface-sunken/40 text-muted hover:border-border-subtle hover:bg-surface-sunken hover:text-foreground"
                    }`}
                  >
                    <span
                      className={`block text-xs font-bold tracking-wide sm:text-sm ${
                        selected ? "text-brand-300" : "text-foreground"
                      }`}
                    >
                      {m.code}
                    </span>
                    <span className="mt-0.5 block text-[10px] opacity-70 sm:text-[11px]">
                      {m.chain}
                    </span>
                    <span
                      className={`mt-1.5 block text-[10px] font-semibold tabular-nums sm:text-[11px] ${
                        selected ? "text-brand-300" : "text-muted"
                      }`}
                    >
                      کارمزد {m.fee}
                    </span>
                    {row && (
                      <span className="mt-1 block text-[10px] tabular-nums opacity-60">
                        موجودی {formatUsdt(Number(row.onChainUsdt))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mb-4 space-y-2">
              <p className="rounded-lg border border-brand-500/20 bg-brand-500/5 px-3 py-2.5 text-xs leading-relaxed text-muted">
                {meta.hint}
              </p>
              <p className="rounded-lg border border-border-subtle bg-surface-sunken/60 px-3 py-2.5 text-xs leading-relaxed text-muted">
                <span className="font-semibold text-foreground">
                  کارمزد شبکه ({meta.code}): {meta.fee}
                </span>
                <span className="mx-1.5 text-border-subtle">·</span>
                {meta.feeNote}. این مبلغ به پلتفرم تعلق ندارد و هنگام ارسال از کیف‌پول شما کسر می‌شود.
              </p>
            </div>

            {/* Address + QR */}
            <label className="mb-1.5 block text-xs font-medium text-muted">
              آدرس واریز ({meta.code})
            </label>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch">
              <div className="flex shrink-0 flex-col items-center justify-center gap-2 rounded-xl border border-border-subtle bg-white p-3 sm:w-[168px]">
                {active?.address ? (
                  <QRCodeSVG
                    value={active.address}
                    size={136}
                    level="M"
                    marginSize={0}
                    bgColor="#ffffff"
                    fgColor="#0a0a0a"
                    title={`Deposit address ${meta.code}`}
                  />
                ) : (
                  <div className="flex h-[136px] w-[136px] items-center justify-center rounded-lg bg-surface-sunken text-[11px] text-muted">
                    …
                  </div>
                )}
                <p className="text-[10px] font-medium text-neutral-600">
                  اسکن با کیف‌پول · {meta.code}
                </p>
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex-1 rounded-xl border border-border-subtle bg-surface-sunken p-3 sm:p-4">
                  <p
                    className="break-all font-mono text-[13px] leading-relaxed text-foreground sm:text-sm"
                    dir="ltr"
                  >
                    {active?.address ?? "در حال ساخت آدرس…"}
                  </p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
                  <Button
                    fullWidth
                    size="md"
                    onClick={copyAddress}
                    disabled={!active?.address}
                    className="gap-2"
                  >
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    {copied ? "کپی شد" : "کپی آدرس"}
                  </Button>
                  <Button
                    fullWidth
                    size="md"
                    variant="secondary"
                    onClick={() => startRefresh(load)}
                    loading={loading}
                  >
                    بررسی موجودی
                  </Button>
                  {active?.explorerUrl && (
                    <a
                      href={active.explorerUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-border-subtle bg-transparent px-4 text-sm font-medium text-muted transition hover:bg-surface-sunken hover:text-foreground sm:w-auto sm:shrink-0"
                    >
                      <ExternalLink size={15} />
                      Explorer
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Spec table */}
            <div className="mt-6 overflow-hidden rounded-xl border border-border-subtle">
              <table className="w-full text-sm">
                <thead className="bg-surface-sunken/80 text-[11px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-4 py-2.5 text-start font-medium">ارز</th>
                    <th className="px-4 py-2.5 text-start font-medium">شبکه</th>
                    <th className="hidden px-4 py-2.5 text-start font-medium sm:table-cell">
                      زنجیره
                    </th>
                    <th className="px-4 py-2.5 text-start font-medium">کارمزد شبکه</th>
                  </tr>
                </thead>
                <tbody>
                  {NETWORK_ORDER.map((id) => {
                    const m = NETWORK_META[id];
                    const on = network === id;
                    return (
                      <tr
                        key={id}
                        className={`border-t border-border-subtle ${
                          on ? "bg-brand-500/10" : ""
                        }`}
                      >
                        <td className="px-4 py-2.5 font-semibold text-foreground">USDT</td>
                        <td className="px-4 py-2.5 text-foreground">{m.code}</td>
                        <td className="hidden px-4 py-2.5 text-muted sm:table-cell">
                          {m.chain}
                        </td>
                        <td className="px-4 py-2.5 text-sm font-semibold tabular-nums text-foreground">
                          {m.fee}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
