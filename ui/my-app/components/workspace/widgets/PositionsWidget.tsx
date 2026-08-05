"use client";

import { memo } from "react";
import DeskPositionsPanel from "@/components/desk-positions/DeskPositionsPanel";
import { normalizeFuturesSymbol } from "@/lib/futures-symbol";
import { useDeskRuntime } from "../desk/DeskRuntimeContext";

function toFuturesContract(symbol: string) {
  return normalizeFuturesSymbol(symbol);
}

function toPositionSymbol(contract: string) {
  const base =
    contract
      .replace(/-SWAP-(USDT|USDC|USD)$/i, "")
      .replace(/-(USDT|USDC|USD)$/i, "")
      .replace(/(USDT|USDC|USD)$/i, "") || "BTC";
  return `${base}/USDT`;
}

function positionMatchesContract(positionSymbol: string, contract: string) {
  const sym = String(positionSymbol ?? "").toUpperCase();
  const pos = toPositionSymbol(contract).toUpperCase();
  const bare = pos.replace("/", "");
  return (
    sym === pos ||
    sym === contract.toUpperCase() ||
    sym.replace("/", "") === bare ||
    toFuturesContract(sym) === contract.toUpperCase()
  );
}

function PositionsWidget() {
  const desk = useDeskRuntime();
  return (
    <DeskPositionsPanel
      lang={desk.lang}
      basePath={desk.basePath}
      futuresSymbol={desk.futuresSymbol}
      positionSymbol={desk.positionSymbol}
      baseAsset={desk.baseAsset}
      positionsTab={desk.positionsTab}
      setPositionsTab={desk.setPositionsTab}
      positions={desk.positions}
      positionHistory={desk.positionHistory}
      positionRows={desk.positionRows}
      totalUnreal={desk.totalUnreal}
      historyRealized={desk.historyRealized}
      draftLevels={desk.draftLevels}
      setDraftLevel={desk.setDraftLevel}
      savingLevelsId={desk.savingLevelsId}
      closingId={desk.closingId}
      onClose={desk.onClose}
      onSaveLevels={desk.onSaveLevels}
      positionMatchesContract={positionMatchesContract}
      fmtPrice={desk.fmtPrice}
      fmtQty={desk.fmtQty}
      fmtSigned={desk.fmtSigned}
      sanitizeDecimal={desk.sanitizeDecimal}
    />
  );
}

export default memo(PositionsWidget);
