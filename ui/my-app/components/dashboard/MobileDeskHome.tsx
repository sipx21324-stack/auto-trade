"use client";

import { useCallback, useEffect, useState } from "react";
import BtcChart from "@/components/BtcChart";
import ConnectTelegramButton from "@/components/ConnectTelegramButton";
import MobileAppScaffold from "@/components/dashboard/MobileAppScaffold";
import HealthStatus from "@/app/(site)/health-status";
import { api } from "@/lib/api-client";
import {
  DEFAULT_MARKET_SYMBOL_ID,
  formatMarketPrice,
  resolveMarketSymbol,
} from "@/lib/market-symbols";
import {
  fetchActiveSignalByResolution,
  type AutotradeSignal,
} from "@/lib/signals";
import { PRODUCT_TIMEFRAME } from "@/lib/timeframe-store";
import { useSignalEvents } from "@/lib/useSignalEvents";
import type { Account, ProfileUser } from "@/lib/types";

/**
 * Mobile dashboard home — chart only; trade/account via menu tabs.
 */
export default function MobileDeskHome({
  profile,
}: {
  profile?: ProfileUser | null;
  accounts: Account[];
}) {
  const chartSymbol = resolveMarketSymbol(DEFAULT_MARKET_SYMBOL_ID);
  const { confirmedSignals, signalExiteds } = useSignalEvents();

  const [price, setPrice] = useState<number | null>(null);
  const [activeSignal, setActiveSignal] = useState<AutotradeSignal | null>(
    null,
  );

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const res = await api.get(
          `/toobit/market/mark-price?symbol=BTC-SWAP-USDT`,
        );
        const p = res.data?.price ? parseFloat(res.data.price) : null;
        if (alive && p) setPrice(p);
      } catch {
        try {
          const res = await api.get(`/market/ticker/${DEFAULT_MARKET_SYMBOL_ID}`);
          const p = res.data?.price ? parseFloat(res.data.price) : null;
          if (alive && p) setPrice(p);
        } catch {
          /* ignore */
        }
      }
    };
    void tick();
    const id = window.setInterval(tick, 3000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  const loadSignal = useCallback(async () => {
    try {
      const sig = await fetchActiveSignalByResolution(PRODUCT_TIMEFRAME);
      setActiveSignal(sig);
    } catch {
      /* keep last */
    }
  }, []);

  useEffect(() => {
    void loadSignal();
    const id = window.setInterval(() => void loadSignal(), 5_000);
    return () => window.clearInterval(id);
  }, [loadSignal]);

  useEffect(() => {
    void loadSignal();
  }, [confirmedSignals.length, signalExiteds.length, loadSignal]);

  const signalType =
    activeSignal?.signalType === "BUY" || activeSignal?.signalType === "SELL"
      ? activeSignal.signalType
      : null;

  const title = (
    <span className="inline-flex min-w-0 max-w-full items-baseline gap-x-2 overflow-hidden">
      <span className="shrink-0">{chartSymbol.ticker}</span>
      {price != null && (
        <span className="min-w-0 truncate font-medium tabular-nums text-foreground/90">
          ${formatMarketPrice(price, chartSymbol)}
        </span>
      )}
      {signalType && (
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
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
      padded={false}
      scroll={false}
      pullToRefresh={false}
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
      <div className="min-h-0 flex-1 overflow-hidden">
        <BtcChart
          signal={activeSignal}
          timeframe={PRODUCT_TIMEFRAME}
          symbolId={DEFAULT_MARKET_SYMBOL_ID}
        />
      </div>
    </MobileAppScaffold>
  );
}
