"use client";

import { registerWidget } from "./register";
import ChartWidget from "../widgets/ChartWidget";
import OrderBookWidget from "../widgets/OrderBookWidget";
import TradesWidget from "../widgets/TradesWidget";
import MoversWidget from "../widgets/MoversWidget";
import CoinInfoWidget from "../widgets/CoinInfoWidget";
import TicketWidget from "../widgets/TicketWidget";
import PositionsWidget from "../widgets/PositionsWidget";
import {
  AiAnalystWidget,
  EconomicCalendarWidget,
  FundingScannerWidget,
  LiquidationMapWidget,
  SmartMoneyWidget,
  WhaleAlertWidget,
} from "../widgets/MarketplacePlaceholder";

let registered = false;

/** Idempotent — call once before rendering the workspace. */
export function ensureDefaultWidgetsRegistered() {
  if (registered) return;
  registered = true;

  registerWidget({
    id: "chart",
    title: "Chart",
    component: ChartWidget,
    minWidth: 320,
    minHeight: 240,
    category: "market",
    description: "TradingView / depth chart",
  });

  registerWidget({
    id: "orderbook",
    title: "Order Book",
    component: OrderBookWidget,
    minWidth: 240,
    minHeight: 280,
    category: "market",
  });

  registerWidget({
    id: "trades",
    title: "Trades",
    component: TradesWidget,
    minWidth: 220,
    minHeight: 240,
    category: "market",
  });

  registerWidget({
    id: "movers",
    title: "Market Scanner",
    component: MoversWidget,
    minWidth: 220,
    minHeight: 240,
    category: "market",
  });

  registerWidget({
    id: "coininfo",
    title: "Coin Info",
    component: CoinInfoWidget,
    minWidth: 240,
    minHeight: 280,
    category: "market",
    description: "Coin fundamentals + trading rules",
  });

  registerWidget({
    id: "ticket",
    title: "Trade",
    component: TicketWidget,
    minWidth: 280,
    minHeight: 360,
    category: "trading",
  });

  registerWidget({
    id: "positions",
    title: "Positions",
    component: PositionsWidget,
    minWidth: 400,
    minHeight: 180,
    category: "portfolio",
  });

  // Marketplace catalog
  registerWidget({
    id: "ai-analyst",
    title: "AI Market Analyst",
    component: AiAnalystWidget,
    category: "marketplace",
    marketplace: true,
    description: "AI bias & levels",
    minWidth: 280,
    minHeight: 240,
  });
  registerWidget({
    id: "whale-alert",
    title: "Whale Alert",
    component: WhaleAlertWidget,
    category: "marketplace",
    marketplace: true,
    minWidth: 280,
    minHeight: 240,
  });
  registerWidget({
    id: "funding-scanner",
    title: "Funding Scanner",
    component: FundingScannerWidget,
    category: "marketplace",
    marketplace: true,
    minWidth: 280,
    minHeight: 240,
  });
  registerWidget({
    id: "smart-money",
    title: "Smart Money Tracker",
    component: SmartMoneyWidget,
    category: "marketplace",
    marketplace: true,
    minWidth: 280,
    minHeight: 240,
  });
  registerWidget({
    id: "econ-calendar",
    title: "Economic Calendar",
    component: EconomicCalendarWidget,
    category: "marketplace",
    marketplace: true,
    minWidth: 280,
    minHeight: 240,
  });
  registerWidget({
    id: "liq-map",
    title: "Liquidation Map",
    component: LiquidationMapWidget,
    category: "marketplace",
    marketplace: true,
    minWidth: 320,
    minHeight: 260,
  });
}
