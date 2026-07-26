"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Headphones,
  Radio,
  Settings2,
  ChartCandlestick,
} from "lucide-react";
import ConnectTelegramButton from "@/components/ConnectTelegramButton";
import TodayPnlCard from "@/components/TodayPnlCard";
import HealthStatus from "@/app/(site)/health-status";
import { api } from "@/lib/api-client";
import { fetchOpenBets } from "@/lib/bets";
import {
  DEFAULT_MARKET_SYMBOL_ID,
  formatMarketPrice,
  resolveMarketSymbol,
} from "@/lib/market-symbols";
import { fetchActiveSignalByResolution } from "@/lib/signals";
import { PRODUCT_TIMEFRAME } from "@/lib/timeframe-store";
import type { Account, ProfileUser } from "@/lib/types";
import { useLanguage } from "@/lib/i18n/context";
import { langMeta, t } from "@/lib/i18n/register";

type ModuleLink = {
  href: string;
  labelKey:
    | "dashNav.signals"
    | "dashNav.positions"
    | "dashNav.trade"
    | "dashNav.ai"
    | "dashNav.support";
  hint: string;
  icon: typeof Radio;
};

/**
 * Mobile dashboard home — overview of all modules (balance + snapshots + links).
 * Full signal desk and trade ticket live on their own routes.
 */
export default function MobileDeskHome({
  profile,
  accounts,
}: {
  profile?: ProfileUser | null;
  accounts: Account[];
}) {
  const { lang } = useLanguage();
  const dir = langMeta[lang].dir;
  const Chevron = dir === "rtl" ? ChevronLeft : ChevronRight;
  const chartSymbol = resolveMarketSymbol(DEFAULT_MARKET_SYMBOL_ID);
  const userId = profile ? `u:${profile.id}` : null;

  const [price, setPrice] = useState<number | null>(null);
  const [signalType, setSignalType] = useState<"BUY" | "SELL" | null>(null);
  const [openCount, setOpenCount] = useState(0);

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
        const [sig, opens] = await Promise.all([
          fetchActiveSignalByResolution(PRODUCT_TIMEFRAME),
          userId ? fetchOpenBets(userId) : Promise.resolve([]),
        ]);
        if (!alive) return;
        setSignalType(
          sig?.signalType === "BUY" || sig?.signalType === "SELL"
            ? sig.signalType
            : null,
        );
        setOpenCount(opens.length);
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
  }, [userId]);

  const balance = useMemo(
    () => accounts.reduce((s, a) => s + Number(a.balance ?? 0), 0),
    [accounts],
  );

  const signalHint = signalType
    ? `${signalType} · ${PRODUCT_TIMEFRAME}m`
    : t(lang, "dashHome.noActiveSignal");

  const modules: ModuleLink[] = [
    {
      href: "/dashboard/signals",
      labelKey: "dashNav.signals",
      hint: signalHint,
      icon: Radio,
    },
    {
      href: "/dashboard/positions",
      labelKey: "dashNav.positions",
      hint: t(lang, "dashHome.openPositions", { count: openCount }),
      icon: ChartCandlestick,
    },
    {
      href: "/dashboard/trade",
      labelKey: "dashNav.trade",
      hint: t(lang, "dashHome.tradeHint"),
      icon: Settings2,
    },
    {
      href: "/dashboard/ai",
      labelKey: "dashNav.ai",
      hint: t(lang, "dashHome.aiHint"),
      icon: Bot,
    },
    {
      href: "/dashboard/support",
      labelKey: "dashNav.support",
      hint: t(lang, "dashHome.supportHint"),
      icon: Headphones,
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <header className="flex shrink-0 items-center gap-2 border-b border-border-subtle px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
            CELORAX
          </p>
          <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
            <h1 className="text-sm font-semibold text-foreground">
              {chartSymbol.ticker}
            </h1>
            {price != null && (
              <span className="tabular-nums text-sm text-foreground/90">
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
          </div>
        </div>
        <HealthStatus compact />
        {profile && (
          <ConnectTelegramButton
            telegramLinked={Boolean(profile.telegramId)}
          />
        )}
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto scroll-thin px-3 py-3">
        <section className="rounded-2xl border border-border-subtle bg-surface px-4 py-3">
          <p className="text-[11px] text-muted">
            {t(lang, "dashNav.totalBalance")}
          </p>
          <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
            $
            {balance.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {profile?.name ?? t(lang, "dash.notSignedIn")}
          </p>
          {userId && (
            <div className="mt-3 border-t border-border-subtle pt-2">
              <TodayPnlCard userId={userId} compact />
            </div>
          )}
        </section>

        <section className="overflow-hidden rounded-2xl border border-border-subtle bg-surface">
          <p className="border-b border-border-subtle px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
            {t(lang, "dashHome.overview")}
          </p>
          <ul className="divide-y divide-border-subtle">
            {modules.map((mod) => {
              const Icon = mod.icon;
              return (
                <li key={mod.href}>
                  <Link
                    href={mod.href}
                    className="flex items-center gap-3 px-3 py-3 transition hover:bg-surface-sunken/50 active:bg-surface-sunken"
                  >
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-surface-sunken text-brand-500">
                      <Icon size={18} strokeWidth={1.9} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold text-foreground">
                        {t(lang, mod.labelKey)}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted">
                        {mod.hint}
                      </span>
                    </span>
                    <Chevron size={16} className="shrink-0 text-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
