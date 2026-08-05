"use client";

import { memo } from "react";
import DeskMarketCoinInfo from "@/components/desk-market/DeskMarketCoinInfo";
import { useDeskRuntime } from "../desk/DeskRuntimeContext";

function CoinInfoWidget() {
  const desk = useDeskRuntime();
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[#0b0b0d]">
      <DeskMarketCoinInfo symbol={desk.futuresSymbol} lang={desk.lang} />
    </div>
  );
}

export default memo(CoinInfoWidget);
