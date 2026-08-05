"use client";

import { create } from "zustand";
import type { BookLevel, MarketTrade } from "@/components/desk-market/types";
import type { MarketChannel } from "@/components/workspace/registry/types";

type TickerSnapshot = {
  last: number;
  high24h?: number;
  low24h?: number;
  change24hPct?: number;
  volumeQuote?: number;
};

type MarketState = {
  symbol: string;
  connected: boolean;
  depth: { bids: BookLevel[]; asks: BookLevel[]; ts: number } | null;
  mark: number | null;
  last: number | null;
  mid: number;
  ticker: TickerSnapshot | null;
  trades: MarketTrade[];
  /** Phase 3 contract — channel ref-counts for per-widget subscribe */
  channelRefs: Partial<Record<MarketChannel, number>>;
  setSymbol: (symbol: string) => void;
  setConnected: (v: boolean) => void;
  setDepth: (depth: MarketState["depth"]) => void;
  setMark: (mark: number | null) => void;
  setLast: (last: number | null) => void;
  setMid: (mid: number) => void;
  setTicker: (ticker: TickerSnapshot | null) => void;
  setTrades: (trades: MarketTrade[]) => void;
  patch: (
    partial: Partial<
      Pick<
        MarketState,
        | "depth"
        | "mark"
        | "last"
        | "mid"
        | "ticker"
        | "trades"
        | "connected"
        | "symbol"
      >
    >,
  ) => void;
  subscribeChannel: (channel: MarketChannel) => () => void;
};

export const useMarketStore = create<MarketState>((set, get) => ({
  symbol: "BTC-SWAP-USDT",
  connected: false,
  depth: null,
  mark: null,
  last: null,
  mid: 0,
  ticker: null,
  trades: [],
  channelRefs: {},
  setSymbol: (symbol) => set({ symbol }),
  setConnected: (connected) => set({ connected }),
  setDepth: (depth) => set({ depth }),
  setMark: (mark) => set({ mark }),
  setLast: (last) => set({ last }),
  setMid: (mid) => set({ mid }),
  setTicker: (ticker) => set({ ticker }),
  setTrades: (trades) => set({ trades }),
  patch: (partial) =>
    set((s) => {
      let changed = false;
      const next: Partial<MarketState> = {};
      (Object.keys(partial) as (keyof typeof partial)[]).forEach((key) => {
        const value = partial[key];
        if (value !== s[key]) {
          (next as Record<string, unknown>)[key] = value;
          changed = true;
        }
      });
      return changed ? next : s;
    }),
  subscribeChannel: (channel) => {
    set((s) => ({
      channelRefs: {
        ...s.channelRefs,
        [channel]: (s.channelRefs[channel] ?? 0) + 1,
      },
    }));
    return () => {
      const cur = get().channelRefs[channel] ?? 0;
      set((s) => ({
        channelRefs: {
          ...s.channelRefs,
          [channel]: Math.max(0, cur - 1),
        },
      }));
    };
  },
}));
