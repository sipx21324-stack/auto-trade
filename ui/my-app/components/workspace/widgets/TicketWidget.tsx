"use client";

import { memo } from "react";
import DeskTradePanel from "@/components/desk-trade/DeskTradePanel";
import { useDeskRuntime } from "../desk/DeskRuntimeContext";

function TicketWidget() {
  const desk = useDeskRuntime();
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
    <DeskTradePanel
      baseAsset={desk.baseAsset}
      balanceUsdt={desk.balanceUsdt}
      side={desk.side}
      setSide={desk.setSide}
      leverage={desk.leverage}
      setLeverage={desk.setLeverage}
      sizeMode={desk.sizeMode}
      switchSizeMode={desk.switchSizeMode}
      marginStr={desk.marginStr}
      setMarginStr={desk.setMarginStr}
      qtyStr={desk.qtyStr}
      setQtyStr={desk.setQtyStr}
      setMarginPct={desk.setMarginPct}
      margin={desk.margin}
      qty={desk.qty}
      notional={desk.notional}
      mid={desk.mid}
      ticketLiq={desk.ticketLiq}
      slStr={desk.slStr}
      setSlStr={desk.setSlStr}
      tpStr={desk.tpStr}
      setTpStr={desk.setTpStr}
      applyTicketTpslPct={desk.applyTicketTpslPct}
      sanitizeDecimal={desk.sanitizeDecimal}
      formatPriceInput={desk.formatPriceInput}
      priceFromOffset={desk.priceFromOffset}
      clampLeverage={desk.clampLeverage}
      err={desk.err}
      ok={desk.ok}
      busy={desk.busy}
      canSubmit={desk.canSubmit}
      accountTradingLocked={desk.accountTradingLocked}
      accountId={desk.accountId}
      onOpen={desk.onOpen}
      onOpenSide={desk.onOpenSide}
      futuresSymbol={desk.futuresSymbol}
      mark={desk.mark}
      lang={desk.lang}
      onStrategyArmed={desk.onStrategyArmed}
      fmtQty={desk.fmtQty}
      fmtPrice={desk.fmtPrice}
      labels={desk.labels.trade}
    />
    </div>
  );
}

export default memo(TicketWidget);
