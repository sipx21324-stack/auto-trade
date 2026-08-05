/** CELORAX AI Strategy DSL — MEXC-style event / technical specs. */

export type AiStrategyKind = 'event_reaction' | 'technical' | 'price' | 'time';

export type AiStrategySideMode = 'both' | 'long' | 'short';

export type AiStrategyConditionType =
  | 'news_keyword'
  | 'vip_post'
  | 'price_move'
  | 'rsi'
  | 'breakout_scan';

export type AiStrategyCondition = {
  type: AiStrategyConditionType;
  params: Record<string, unknown>;
};

export type AiStrategySpec = {
  kind: AiStrategyKind;
  symbol: string;
  leverage: number;
  open: {
    logic: 'OR' | 'AND';
    conditions: AiStrategyCondition[];
  };
  close: {
    tpRoiPct: number;
    slRoiPct: number;
  };
  sideMode: AiStrategySideMode;
  /** Human labels for UI */
  labels?: {
    title?: string;
    longTrigger?: string;
    shortTrigger?: string;
  };
};

export type AiStrategyInstanceStatus =
  | 'draft'
  | 'armed'
  | 'running'
  | 'paused'
  | 'stopped'
  | 'error';

export type FeedTab = 'hot' | 'roi' | 'wr';

export type PendingPriceWatch = {
  eventId: number;
  eventAt: number;
  refPrice: number;
  windowMs: number;
  upPct: number;
  downPct: number;
  source: string;
  text: string;
};

export function defaultEventSpec(symbol: string): AiStrategySpec {
  const base = symbol.replace(/-SWAP-.*$/i, '').replace(/USDT$/i, '') || 'BTC';
  return {
    kind: 'event_reaction',
    symbol,
    leverage: 20,
    sideMode: 'both',
    open: {
      logic: 'OR',
      conditions: [
        {
          type: 'news_keyword',
          params: {
            keywords: ['trump', 'tariff', 'fed', 'etf'],
            windowMinutes: 5,
          },
        },
        {
          type: 'price_move',
          params: { upPct: 0.5, downPct: 0.5, windowMinutes: 5 },
        },
      ],
    },
    close: { tpRoiPct: 10, slRoiPct: 10 },
    labels: {
      title: `${base} Event Reaction`,
      longTrigger: `After news keyword hit, if price rises 0.5% within 5m → Long`,
      shortTrigger: `After news keyword hit, if price falls 0.5% within 5m → Short`,
    },
  };
}
