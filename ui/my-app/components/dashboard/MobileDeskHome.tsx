"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ConnectTelegramButton from "@/components/ConnectTelegramButton";
import DashboardSidebar from "@/components/DashboardSidebar";
import MobileAppScaffold from "@/components/dashboard/MobileAppScaffold";
import HealthStatus from "@/app/(site)/health-status";
import { api } from "@/lib/api-client";
import {
  DEFAULT_MARKET_SYMBOL_ID,
  formatMarketPrice,
  resolveMarketSymbol,
} from "@/lib/market-symbols";
import { fetchActiveSignalByResolution } from "@/lib/signals";
import { PRODUCT_TIMEFRAME } from "@/lib/timeframe-store";
import type { Account, ProfileUser } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/context";
import { t } from "@/lib/i18n/register";

/**
 * Mobile dashboard home — trade ticket (same as /dashboard/trade).
 */
export default function MobileDeskHome({
  profile,
  accounts,
}: {
  profile?: ProfileUser | null;
  accounts: Account[];
}) {
  const { lang } = useLanguage();
  const chartSymbol = resolveMarketSymbol(DEFAULT_MARKET_SYMBOL_ID);

  const [price, setPrice] = useState<number | null>(null);
  const [signalType, setSignalType] = useState<"BUY" | "SELL" | null>(null);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const res = await api.get(`/market/ticker/${DEFAULT_MARKET_SYMBOL_ID}`);
        const p = res.data?.price ? parseFloat(res.data.price) : null;
        if (alive && p) setPrice(p);
      } catch {
        /* ignore */
      }
    };
    void tick();
    const id = window.setInterval(tick, 3000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const sig = await fetchActiveSignalByResolution(PRODUCT_TIMEFRAME);
        if (!alive) return;
        setSignalType(
          sig?.signalType === "BUY" || sig?.signalType === "SELL"
            ? sig.signalType
            : null,
        );
      } catch {
        /* ignore */
      }
    };
    void load();
    const id = window.setInterval(load, 8000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  const title = (
    <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span>{chartSymbol.ticker}</span>
      {price != null && (
        <span className="font-medium tabular-nums text-foreground/90">
          ${formatMarketPrice(price, chartSymbol)}
        </span>
      )}
      {signalType && (
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
            signalType === "BUY"
              ? "bg-profit-500/15 text-profit-500"
              : "bg-loss-500/15 text-loss-500"
          }`}
        >
          {signalType}
        </span>
      )}
    </span>
  );

  return (
    <MobileAppScaffold
      brand
      loggedIn={Boolean(profile)}
      title={title}
      actions={
        <>
          <HealthStatus compact />
          {profile && (
            <ConnectTelegramButton
              telegramLinked={Boolean(profile.telegramId)}
            />
          )}
        </>
      }
    >
      <div className="space-y-3">
        {profile ? (
          <div className="rounded-2xl border border-border-subtle bg-surface p-3">
            <DashboardSidebar
              user={profile}
              accounts={accounts}
              embedded
            />
          </div>
        ) : (
          <section className="rounded-2xl border border-border-subtle bg-surface px-4 py-4">
            <p className="text-[12px] font-medium text-foreground">
              {t(lang, "dash.notSignedIn")}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {t(lang, "dash.signinHint")}
            </p>
            <div className="mt-3 flex gap-2">
              <Link
                href="/login?next=/dashboard"
                className="flex-1 rounded-lg border border-border-strong py-2 text-center text-[12px] font-medium text-foreground transition hover:bg-surface-sunken"
              >
                {t(lang, "dash.signin")}
              </Link>
              <Link
                href="/register"
                className="flex-1 rounded-lg bg-brand-500 py-2 text-center text-[12px] font-semibold text-[#09090b] transition hover:bg-brand-400"
              >
                {t(lang, "dash.createAccount")}
              </Link>
            </div>
          </section>
        )}
      </div>
    </MobileAppScaffold>
  );
}
