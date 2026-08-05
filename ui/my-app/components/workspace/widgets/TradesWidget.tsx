"use client";

import { memo, useEffect } from "react";
import DeskMarketTrades from "@/components/desk-market/DeskMarketTrades";
import { useMarketStore } from "@/stores/marketStore";
import { useDeskRuntime } from "../desk/DeskRuntimeContext";

function TradesWidget() {
  const desk = useDeskRuntime();
  const trades = useMarketStore((s) => s.trades);
  const subscribeChannel = useMarketStore((s) => s.subscribeChannel);

  useEffect(() => subscribeChannel("TRADES"), [subscribeChannel]);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[#0b0b0d]">
      <DeskMarketTrades
        symbol={desk.futuresSymbol}
        trades={trades.length ? trades : desk.trades}
        labels={{
          price: desk.labels.market.price,
          qty: desk.labels.market.qty,
          time: desk.labels.market.time,
        }}
      />
    </div>
  );
}

export default memo(TradesWidget);
