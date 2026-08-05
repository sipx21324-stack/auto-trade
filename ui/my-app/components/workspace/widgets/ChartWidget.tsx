"use client";

import { memo } from "react";
import DeskChartPanel from "@/components/desk-chart/DeskChartPanel";
import { BulletChatLayer } from "@/components/bullet-chat/BulletChatLayer";
import { useDeskRuntime } from "../desk/DeskRuntimeContext";

function ChartWidget() {
  const desk = useDeskRuntime();
  return (
    <section className="relative h-full min-h-0 w-full flex-1 overflow-hidden bg-[#09090b]">
      <div className="absolute inset-0 flex h-full w-full flex-col">
        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0 h-full w-full">
            <DeskChartPanel
              futuresSymbol={desk.futuresSymbol}
              timeframe="5"
              positions={desk.chartPositions}
              bids={desk.bids}
              asks={desk.asks}
              onTradeSide={(s) => desk.setSide(s)}
            />
          </div>
        </div>
        <div className="h-14 shrink-0" aria-hidden />
      </div>
      <BulletChatLayer symbol={desk.futuresSymbol} />
    </section>
  );
}

export default memo(ChartWidget);
