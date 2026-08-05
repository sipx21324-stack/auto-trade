"use client";

import { useEffect, useRef } from "react";
import { useToobitMarketStream } from "@/lib/useToobitMarketStream";
import { useMarketStore } from "@/stores/marketStore";
import { useTerminalStore } from "@/stores/terminalStore";
import type { MarketChannel } from "../registry/types";

const ALWAYS_ON: MarketChannel[] = ["BTC_PRICE", "ORDERBOOK", "TRADES"];

/**
 * Sole owner of the Toobit market socket for the trading workspace.
 * Widgets should call marketStore.subscribeChannel() and read from the store.
 */
export default function MarketGateway({
  symbol: symbolProp,
}: {
  /** Override terminal store symbol (preferred from desk URL). */
  symbol?: string;
} = {}) {
  const storeSymbol = useTerminalStore((s) => s.symbol);
  const symbol = symbolProp || storeSymbol;
  const channelRefs = useMarketStore((s) => s.channelRefs);
  const {
    depth,
    mark,
    last,
    ticker,
    trades,
    connected,
  } = useToobitMarketStream(symbol);

  // Avoid re-entry when parent re-renders from the same store patch.
  const lastWrite = useRef<string>("");

  useEffect(() => {
    const needed = new Set<MarketChannel>(ALWAYS_ON);
    for (const [ch, n] of Object.entries(channelRefs) as [
      MarketChannel,
      number,
    ][]) {
      if ((n ?? 0) > 0) needed.add(ch);
    }
    void needed;
  }, [channelRefs]);

  useEffect(() => {
    const bid = depth?.bids?.[0]?.price ?? 0;
    const ask = depth?.asks?.[0]?.price ?? 0;
    const bookMid =
      bid > 0 && ask > 0 ? (bid + ask) / 2 : bid || ask || 0;
    const liveLast =
      last != null && last > 0
        ? last
        : ticker?.last != null && ticker.last > 0
          ? ticker.last
          : 0;
    const mid =
      liveLast || bookMid || (mark != null && mark > 0 ? mark : 0) || 0;

    const signature = [
      symbol,
      connected ? 1 : 0,
      depth?.ts ?? 0,
      mark ?? 0,
      last ?? 0,
      mid,
      trades[0]?.time ?? 0,
      trades.length,
      ticker?.last ?? 0,
    ].join("|");

    if (lastWrite.current === signature) return;
    lastWrite.current = signature;

    useMarketStore.getState().patch({
      symbol,
      connected,
      depth: depth
        ? {
            bids: depth.bids,
            asks: depth.asks,
            ts: depth.ts,
          }
        : null,
      mark,
      last,
      mid,
      ticker: ticker
        ? {
            last: ticker.last,
            high24h: ticker.high,
            low24h: ticker.low,
            change24hPct: ticker.change24hPct,
            volumeQuote: ticker.volumeQuote,
          }
        : null,
      trades: trades ?? [],
    });
  }, [symbol, depth, mark, last, ticker, trades, connected]);

  return null;
}
