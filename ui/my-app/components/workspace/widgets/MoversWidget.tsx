"use client";

import { memo } from "react";
import DeskMarketMovers from "@/components/desk-market/DeskMarketMovers";
import { useDeskRuntime } from "../desk/DeskRuntimeContext";

function MoversWidget() {
  const desk = useDeskRuntime();
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[#0b0b0d]">
      <DeskMarketMovers
        activeSymbol={desk.futuresSymbol}
        onSelectSymbol={desk.onSelectSymbol}
        lang={desk.lang}
        labels={{
          empty: desk.labels.market.moversEmpty,
          trading: desk.labels.market.trading,
        }}
      />
    </div>
  );
}

export default memo(MoversWidget);
