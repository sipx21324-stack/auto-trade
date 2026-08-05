"use client";

import { memo, useEffect } from "react";
import DeskOrderBook from "@/components/desk-market/DeskOrderBook";
import { useMarketStore } from "@/stores/marketStore";
import { useDeskRuntime } from "../desk/DeskRuntimeContext";

function OrderBookWidget() {
  const desk = useDeskRuntime();
  const depth = useMarketStore((s) => s.depth);
  const mid = useMarketStore((s) => s.mid);
  const mark = useMarketStore((s) => s.mark);
  const subscribeChannel = useMarketStore((s) => s.subscribeChannel);

  useEffect(() => subscribeChannel("ORDERBOOK"), [subscribeChannel]);

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[#0b0b0d]">
      <DeskOrderBook
        bids={depth?.bids ?? desk.bids}
        asks={depth?.asks ?? desk.asks}
        mid={mid || desk.mid}
        mark={mark ?? desk.mark}
        labels={{
          price: desk.labels.market.price,
          qty: desk.labels.market.qty,
          total: desk.labels.market.total,
          mark: desk.labels.market.mark,
        }}
      />
    </div>
  );
}

export default memo(OrderBookWidget);
