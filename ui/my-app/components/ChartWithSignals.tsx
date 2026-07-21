"use client";

import { useState, useEffect, useCallback } from "react";
import { api } from "@/lib/api-client";
import BtcChart from "./BtcChart";
import AutotradePanel from "./AutotradePanel";
import TradingTerminal from "./TradingTerminal";
import SignalCard from "@/components/signals/SignalCard";
import TradeMetrics from "@/components/signals/TradeMetrics";
import type { AutotradeSignal } from "@/lib/signals";
import { useTimeframe } from "@/lib/timeframe-store";

/**
 * Two-column layout:
 *  - Left: TradingView chart with signal markers
 *  - Right: Active signal summary, trade metrics, and autotrade panel
 */
export default function ChartWithSignals({
  profile,
}: {
  profile?: import("@/lib/types").ProfileUser | null;
}) {
  const [signals, setSignals] = useState<AutotradeSignal[]>([]);
  const [currentPrice, setCurrentPrice] = useState<number | null>(null);
  const [activeTimeframe] = useTimeframe();

  const handleSignalsLoaded = useCallback(
    (loaded: AutotradeSignal[]) => {
      setSignals(loaded);
    },
    [],
  );

  useEffect(() => {
    const fetchPrice = async () => {
      try {
        const res = await api.get("/market/ticker");
        const price = res.data?.price ? parseFloat(res.data.price) : null;
        if (price) setCurrentPrice(price);
      } catch {
        // silent — ticker polling is best-effort
      }
    };
    fetchPrice();
    const interval = setInterval(fetchPrice, 3000);
    return () => clearInterval(interval);
  }, []);

  const activeSignal = signals[0] ?? null;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-4 overflow-hidden p-4">
      <div className="flex min-h-0 flex-1 gap-4">
        {/* Left column — Chart */}
        <div className="min-h-0 flex-1 overflow-hidden rounded-xl shadow-sm">
          <BtcChart
            signal={activeSignal}
            timeframe={activeTimeframe === "30" ? "30" : "5"}
          />
        </div>

        {/* Right column — Signal details */}
        <div className="flex w-80 shrink-0 flex-col gap-3 overflow-y-auto scroll-thin lg:w-96">
          <SignalCard signal={activeSignal} currentPrice={currentPrice} />
          <TradeMetrics signal={activeSignal} currentPrice={currentPrice} />
          <div className="rounded-xl bg-surface shadow-sm">
            <AutotradePanel onSignalsLoaded={handleSignalsLoaded} />
          </div>
        </div>
      </div>

      <div className="h-[320px] w-full shrink-0 overflow-hidden rounded-xl shadow-sm lg:h-[360px]">
        <TradingTerminal
          currentPrice={currentPrice}
          profile={profile ? { id: profile.id, role: profile.role } : null}
        />
      </div>
    </div>
  );
}
