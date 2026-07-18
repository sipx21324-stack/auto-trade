"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { fetchDepositStatus, type DepositStatus } from "./actions";

type Props = {
  accountId: number;
  initial: { data?: DepositStatus; error?: string };
};

export default function DepositClient({ accountId, initial }: Props) {
  const [status, setStatus] = useState<DepositStatus | null>(initial.data ?? null);
  const [copied, setCopied] = useState(false);
  const [loading, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(initial.error ?? null);
  const [success, setSuccess] = useState<string | null>(null);
  const firstUsdt = useRef<number | null>(initial.data?.onChainUsdt ?? null);

  const load = useCallback(async () => {
    setError(null);
    const result = await fetchDepositStatus(accountId);

    if (result.error) {
      setError(result.error);
      return;
    }

    if (result.data) {
      setStatus(result.data);

      if (firstUsdt.current === null) {
        firstUsdt.current = Number(result.data.onChainUsdt ?? 0);
      } else if (Number(result.data.onChainUsdt ?? 0) > firstUsdt.current) {
        setSuccess("Deposit detected. Your real account balance has increased.");
      }
    }
  }, [accountId]);

  useEffect(() => {
    const interval = setInterval(() => startRefresh(load), 15000);
    return () => clearInterval(interval);
  }, [load, startRefresh]);

  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timeout);
  }, [copied]);

  const copyAddress = async () => {
    if (!status?.address) return;
    await navigator.clipboard.writeText(status.address);
    setCopied(true);
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">USDT TRC20 deposit</p>
          <h1 className="text-xl font-semibold text-foreground">Fund real account</h1>
        </div>
        <div className="flex gap-2">
          <Link
            href="/"
            className="rounded-lg bg-surface-sunken px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-brand-500/10"
          >
            Back to trade
          </Link>
          <Link
            href="/login"
            className="rounded-lg bg-brand-500 px-3 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            Sign in
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-loss-500/30 bg-loss-500/10 p-4 text-sm font-medium text-loss-600">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-xl border border-profit-500/30 bg-profit-500/10 p-4 text-sm font-medium text-profit-600">
          {success}
        </div>
      )}

      <section className="rounded-2xl border border-white/10 bg-surface p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted">Live wallet balance</p>
          <button
            type="button"
            onClick={() => startRefresh(load)}
            className="text-xs font-medium text-brand-600 hover:text-brand-500"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-surface-sunken p-4">
            <p className="text-xs text-muted">USDT</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {status ? Number(status.onChainUsdt).toLocaleString() : "—"}
            </p>
          </div>
          <div className="rounded-xl bg-surface-sunken p-4">
            <p className="text-xs text-muted">Account balance</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {status ? Number(status.accountBalance).toLocaleString() : "—"}
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-surface p-6 shadow-sm">
        <p className="text-sm font-medium text-foreground">Your TRC20 deposit address</p>
        <p className="mt-2 text-xs text-muted">
          Send only <span className="font-semibold text-foreground">USDT (TRC20)</span> to this address.
          Deposits are detected automatically and your real account balance will increase after on-chain confirmation.
        </p>

        <div className="mt-4 flex flex-col gap-3 rounded-xl bg-surface-sunken p-4">
          <p className="break-all font-mono text-lg text-foreground">
            {status?.address ?? "Generating address..."}
          </p>
          <div className="flex gap-3">
            <Button fullWidth size="md" onClick={copyAddress} disabled={!status?.address}>
              {copied ? "Copied" : "Copy address"}
            </Button>
            <Button
              fullWidth
              size="md"
              variant="secondary"
              onClick={() => startRefresh(load)}
              loading={loading}
            >
              Check balance
            </Button>
          </div>
        </div>

        {status?.address && (
          <p className="mt-4 break-all text-xs text-muted">
            Tronscan:{" "}
            <a
              href={`https://tronscan.org/#/address/${status.address}`}
              target="_blank"
              rel="noreferrer"
              className="text-brand-600 underline"
            >
              {status.address}
            </a>
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-surface p-6 shadow-sm">
        <p className="text-sm font-medium text-foreground">How it works</p>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted">
          <li>Send USDT on the <span className="font-semibold text-foreground">TRON (TRC20)</span> network to the address above.</li>
          <li>This address belongs to your real trading account.</li>
          <li>When the transfer confirms on-chain, the watcher will update your account balance automatically.</li>
          <li>Do not send other tokens or coins to this address.</li>
        </ul>
      </section>
    </main>
  );
}
