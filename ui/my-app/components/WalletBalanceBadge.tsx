"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Wallet } from "lucide-react";
import { api } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";
import type { Account } from "@/lib/types";

function pickAccount(accounts: Account[]): Account | null {
  if (!accounts.length) return null;
  return (
    accounts.find((a) => a.isActive) ??
    accounts.find((a) => a.type === "real") ??
    accounts[0] ??
    null
  );
}

function fmtBalance(raw: number | string) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: n >= 1000 ? 2 : 4,
  });
}

export default function WalletBalanceBadge({
  loggedIn,
  compact = false,
}: {
  loggedIn: boolean;
  compact?: boolean;
}) {
  const { lang } = useLanguage();
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(loggedIn);

  const refresh = useCallback(async () => {
    if (!loggedIn) {
      setAccount(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get<Account[]>("/accounts");
      setAccount(pickAccount(res.data ?? []));
    } catch {
      setAccount(null);
    } finally {
      setLoading(false);
    }
  }, [loggedIn]);

  useEffect(() => {
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    const id = window.setInterval(() => void refresh(), 30_000);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(id);
    };
  }, [refresh]);

  const currency = account?.currency ?? "USDT";
  const balanceLabel = useMemo(() => {
    if (loading) return "…";
    if (!account) return "0";
    return fmtBalance(account.balance);
  }, [account, loading]);

  if (!loggedIn) {
    return (
      <Link
        href="/login?next=/wallet"
        className={`flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-sunken/50 text-xs font-medium text-muted transition hover:border-brand-500/40 hover:text-foreground ${
          compact ? "px-2 py-1.5" : "px-2.5 py-1.5"
        }`}
        title={t(lang, "nav.walletLogin")}
      >
        <Wallet size={14} className="text-brand-400" />
        {!compact && (
          <span className="hidden sm:inline">{t(lang, "nav.wallet")}</span>
        )}
      </Link>
    );
  }

  return (
    <Link
      href="/wallet"
      className={`flex items-center gap-1.5 rounded-full border border-brand-500/30 bg-brand-500/10 text-xs font-semibold text-brand-300 transition hover:border-brand-400/50 hover:bg-brand-500/15 ${
        compact ? "px-2 py-1.5" : "px-2.5 py-1.5"
      }`}
      title={t(lang, "nav.walletBalance")}
    >
      <Wallet size={14} className="shrink-0 text-brand-400" />
      <span className="font-mono tabular-nums">{balanceLabel}</span>
      {!compact && (
        <span className="hidden text-[10px] font-medium uppercase tracking-wide text-muted sm:inline">
          {currency}
        </span>
      )}
      {compact && (
        <span className="text-[9px] font-medium uppercase tracking-wide text-muted">
          {currency}
        </span>
      )}
    </Link>
  );
}
