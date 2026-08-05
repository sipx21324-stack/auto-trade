"use client";

import { create } from "zustand";

type TerminalState = {
  symbol: string;
  accountId: number | null;
  leverage: number;
  basePath: "/futures" | "/practice";
  variant: "futures" | "practice";
  setSymbol: (symbol: string) => void;
  setAccountId: (id: number | null) => void;
  setLeverage: (n: number) => void;
  setBasePath: (p: "/futures" | "/practice") => void;
  setVariant: (v: "futures" | "practice") => void;
  hydrate: (partial: Partial<
    Pick<
      TerminalState,
      "symbol" | "accountId" | "leverage" | "basePath" | "variant"
    >
  >) => void;
};

export const useTerminalStore = create<TerminalState>((set) => ({
  symbol: "BTC-SWAP-USDT",
  accountId: null,
  leverage: 10,
  basePath: "/futures",
  variant: "futures",
  setSymbol: (symbol) => set({ symbol }),
  setAccountId: (accountId) => set({ accountId }),
  setLeverage: (leverage) => set({ leverage }),
  setBasePath: (basePath) => set({ basePath }),
  setVariant: (variant) => set({ variant }),
  hydrate: (partial) => set(partial),
}));
