"use client";

import { create } from "zustand";
import type { Account } from "@/lib/types";

type WalletState = {
  accounts: Account[];
  activeAccountId: number | null;
  balanceUsdt: number;
  tradingLocked: boolean;
  setAccounts: (accounts: Account[]) => void;
  setActiveAccountId: (id: number | null) => void;
  setBalanceUsdt: (n: number) => void;
  setTradingLocked: (v: boolean) => void;
  hydrate: (
    partial: Partial<
      Pick<
        WalletState,
        "accounts" | "activeAccountId" | "balanceUsdt" | "tradingLocked"
      >
    >,
  ) => void;
};

export const useWalletStore = create<WalletState>((set) => ({
  accounts: [],
  activeAccountId: null,
  balanceUsdt: 0,
  tradingLocked: false,
  setAccounts: (accounts) => set({ accounts }),
  setActiveAccountId: (activeAccountId) => set({ activeAccountId }),
  setBalanceUsdt: (balanceUsdt) => set({ balanceUsdt }),
  setTradingLocked: (tradingLocked) => set({ tradingLocked }),
  hydrate: (partial) => set(partial),
}));
