"use client";

import { useState } from "react";
import DeskOrderBook from "./DeskOrderBook";
import DeskMarketTrades from "./DeskMarketTrades";
import DeskMarketMovers from "./DeskMarketMovers";
import DeskMarketCoinInfo from "./DeskMarketCoinInfo";
import type { BookLevel, MarketTrade } from "./types";

export type DeskMarketTab = "book" | "trades" | "movers" | "info";

export default function DeskMarketSidebar({
  symbol,
  bids,
  asks,
  mid,
  mark,
  trades,
  onSelectSymbol,
  labels,
  lang = "en",
}: {
  symbol: string;
  bids: BookLevel[];
  asks: BookLevel[];
  mid: number;
  mark: number | null;
  /** Live tape from parent stream — avoids empty remount on tab switch. */
  trades?: MarketTrade[];
  onSelectSymbol: (symbol: string) => void;
  lang?: "fa" | "en" | "ar" | "ru" | string;
  labels: {
    orderBook: string;
    trades: string;
    movers: string;
    info?: string;
    price: string;
    qty: string;
    total: string;
    mark: string;
    time: string;
    moversEmpty: string;
    trading: string;
    filterAll?: string;
    filterPullback?: string;
    filterRally?: string;
    filterNewHigh?: string;
    filterNewLow?: string;
  };
}) {
  const [tab, setTab] = useState<DeskMarketTab>("book");

  const tabs: { id: DeskMarketTab; label: string }[] = [
    { id: "book", label: labels.orderBook },
    { id: "trades", label: labels.trades },
    { id: "movers", label: labels.movers },
    { id: "info", label: labels.info ?? "Info" },
  ];

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-[#0b0b0d]">
      <div className="flex h-8 shrink-0 items-center gap-0.5 border-b border-white/[0.06] bg-[#08080a] px-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`relative h-full px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] transition ${
              tab === t.id
                ? "text-white"
                : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {t.label}
            {tab === t.id ? (
              <span className="absolute inset-x-1.5 bottom-0 h-[2px] rounded-full bg-brand-500" />
            ) : null}
          </button>
        ))}
      </div>

      {/* Keep panels mounted so trades/book state survives tab switches */}
      <div
        className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
          tab === "book" ? "" : "hidden"
        }`}
      >
        <DeskOrderBook
          bids={bids}
          asks={asks}
          mid={mid}
          mark={mark}
          labels={{
            price: labels.price,
            qty: labels.qty,
            total: labels.total,
            mark: labels.mark,
          }}
        />
      </div>
      <div
        className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
          tab === "trades" ? "" : "hidden"
        }`}
      >
        <DeskMarketTrades
          symbol={symbol}
          trades={trades}
          labels={{
            price: labels.price,
            qty: labels.qty,
            time: labels.time,
          }}
        />
      </div>
      <div
        className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
          tab === "movers" ? "" : "hidden"
        }`}
      >
        <DeskMarketMovers
          activeSymbol={symbol}
          onSelectSymbol={onSelectSymbol}
          lang={lang}
          labels={{
            empty: labels.moversEmpty,
            trading: labels.trading,
            filters: {
              all: labels.filterAll,
              pullback: labels.filterPullback,
              rally: labels.filterRally,
              newHigh: labels.filterNewHigh,
              newLow: labels.filterNewLow,
            },
          }}
        />
      </div>
      <div
        className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
          tab === "info" ? "" : "hidden"
        }`}
      >
        <DeskMarketCoinInfo symbol={symbol} lang={lang} />
      </div>
    </section>
  );
}
