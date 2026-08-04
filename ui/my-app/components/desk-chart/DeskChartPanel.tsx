"use client";

import { useEffect, useState } from "react";
import BtcChart, { type ChartPositionLine } from "@/components/BtcChart";
import { type DeskChartMode } from "./ChartModeMenu";
import DepthChart, { type DepthLevel } from "./DepthChart";
import OriginalChart from "./OriginalChart";

const STORAGE_KEY = "desk-chart-mode";

function readStoredMode(): DeskChartMode {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === "original" || v === "tradingview" || v === "depth") return v;
  } catch {
    /* ignore */
  }
  return "tradingview";
}

export default function DeskChartPanel({
  futuresSymbol,
  positions,
  bids,
  asks,
  timeframe = "5",
  onTradeSide,
}: {
  futuresSymbol: string;
  positions?: ChartPositionLine[];
  bids: DepthLevel[];
  asks: DepthLevel[];
  timeframe?: string;
  onTradeSide?: (side: "long" | "short") => void;
}) {
  const [mode, setMode] = useState<DeskChartMode>("tradingview");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setMode(readStoredMode());
    setHydrated(true);
  }, []);

  const onModeChange = (next: DeskChartMode) => {
    setMode(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  };

  // Always fill the desk chart cell — absolute parents need an explicit height chain.
  // Force LTR: TradingView / canvas charts break under document dir=rtl (fa).
  const shell = "h-full min-h-0 w-full";

  if (!hydrated) {
    return <div className={`${shell} bg-[#09090b]`} dir="ltr" />;
  }

  if (mode === "original") {
    return (
      <div className={shell} dir="ltr">
        <OriginalChart
          symbol={futuresSymbol}
          mode={mode}
          onModeChange={onModeChange}
        />
      </div>
    );
  }

  if (mode === "depth") {
    return (
      <div className={shell} dir="ltr">
        <DepthChart
          bids={bids}
          asks={asks}
          mode={mode}
          onModeChange={onModeChange}
        />
      </div>
    );
  }

  return (
    <div className={shell} dir="ltr">
      <BtcChart
        key={futuresSymbol}
        timeframe={timeframe}
        futuresSymbol={futuresSymbol}
        positions={positions}
        chartMode={mode}
        onChartModeChange={onModeChange}
        onTradeSide={onTradeSide}
      />
    </div>
  );
}
