"use client";

import {
  createContext,
  useContext,
  type ReactNode,
} from "react";
import type { Account, Position } from "@/lib/types";
import type { BookLevel, MarketTrade } from "@/components/desk-market/types";
import type { Lang } from "@/lib/i18n/register";

export type PositionRow = {
  pos: Position;
  entry: number;
  q: number;
  lev: number;
  posMargin: number;
  unreal: number | null;
  roe: number | null;
  liq: number | null;
  notionalPos: number;
  markPx: number;
  base: string;
  contract: string;
};

export type DeskRuntime = {
  lang: Lang;
  futuresSymbol: string;
  basePath: "/futures" | "/practice";
  baseAsset: string;
  positionSymbol: string;
  mid: number;
  mark: number | null;
  bids: BookLevel[];
  asks: BookLevel[];
  trades: MarketTrade[];
  chartPositions: Position[];
  positions: Position[];
  positionHistory: Position[];
  positionRows: PositionRow[];
  positionsTab: "open" | "history";
  setPositionsTab: (tab: "open" | "history") => void;
  totalUnreal: number;
  historyRealized: number;
  levelDrafts: Record<number, { sl: string; tp: string }>;
  draftLevels: (pos: Position) => { sl: string; tp: string };
  setDraftLevel: (
    posId: number,
    field: "sl" | "tp",
    value: string,
    pos: Position,
  ) => void;
  savingLevelsId: number | null;
  closingId: number | null;
  onClose: (pos: Position) => void;
  onSaveLevels: (pos: Position) => void;
  onSelectSymbol: (symbol: string) => void;
  // ticket
  side: "long" | "short";
  setSide: (s: "long" | "short") => void;
  leverage: number;
  setLeverage: (n: number) => void;
  sizeMode: "margin" | "qty";
  switchSizeMode: (m: "margin" | "qty") => void;
  marginStr: string;
  setMarginStr: (v: string) => void;
  qtyStr: string;
  setQtyStr: (v: string) => void;
  setMarginPct: (pct: number) => void;
  margin: number;
  qty: number;
  notional: number;
  ticketLiq: number | null;
  slStr: string;
  setSlStr: (v: string) => void;
  tpStr: string;
  setTpStr: (v: string) => void;
  applyTicketTpslPct: (pct: number) => void;
  sanitizeDecimal: (raw: string) => string;
  formatPriceInput: (n: number) => string;
  priceFromOffset: (
    mid: number,
    side: "long" | "short",
    kind: "sl" | "tp",
    pct: number,
  ) => number | null;
  clampLeverage: (n: number) => number;
  err: string | null;
  ok: string | null;
  busy: boolean;
  canSubmit: boolean;
  accountTradingLocked: boolean;
  accountId: number | null;
  balanceUsdt: number;
  onOpen: () => void;
  onOpenSide: (side: "long" | "short") => void;
  onStrategyArmed?: () => void;
  fmtQty: (n: number, max?: number) => string;
  fmtPrice: (n: number) => string;
  fmtSigned: (n: number, max?: number) => string;
  labels: {
    market: Record<string, string>;
    trade: Record<string, string>;
    positions: Record<string, string>;
  };
  accounts: Account[];
};

const DeskRuntimeContext = createContext<DeskRuntime | null>(null);

export function DeskRuntimeProvider({
  value,
  children,
}: {
  value: DeskRuntime;
  children: ReactNode;
}) {
  return (
    <DeskRuntimeContext.Provider value={value}>
      {children}
    </DeskRuntimeContext.Provider>
  );
}

export function useDeskRuntime(): DeskRuntime {
  const ctx = useContext(DeskRuntimeContext);
  if (!ctx) {
    throw new Error("useDeskRuntime must be used within DeskRuntimeProvider");
  }
  return ctx;
}
