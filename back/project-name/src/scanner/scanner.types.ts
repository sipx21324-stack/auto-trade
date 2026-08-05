/** Market Scanner AI — category ids & signal types. */

export type ScannerCategory =
  | 'all'
  | 'hot'
  | 'breakout'
  | 'pullback'
  | 'volume'
  | 'liquidation'
  | 'whale'
  | 'smart_money'
  | 'funding_oi'
  | 'volatility'
  | 'ai';

export type ScannerSignal =
  | 'breakout'
  | 'pullback'
  | 'rally'
  | 'new_high'
  | 'new_low'
  | 'volume_spike'
  | 'price_up'
  | 'price_down'
  | 'high_vol_up'
  | 'high_vol_down'
  | 'whale_flow'
  | 'smart_money'
  | 'funding_stress'
  | 'liquidation_zone'
  | 'volatility'
  | 'ai_pick';

export type ScannerMarketInput = {
  symbol: string;
  underlying: string;
  displayName: string | null;
  iconUrl: string | null;
  last: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  volumeQuote: number;
  sparkline: number[];
};

export type ScannerHit = {
  symbol: string;
  underlying: string;
  displayName: string | null;
  iconUrl: string | null;
  last: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  volumeQuote: number;
  signals: ScannerSignal[];
  primarySignal: ScannerSignal;
  score: number;
  reasons: string[];
  tags: string[];
  aiScore?: number | null;
  aiBias?: 'bullish' | 'bearish' | 'neutral' | null;
  updatedAt: number;
};

export const SCANNER_CATEGORY_META: Record<
  ScannerCategory,
  { emoji: string; labelEn: string; labelFa: string }
> = {
  all: { emoji: '◎', labelEn: 'All', labelFa: 'همه' },
  hot: { emoji: '🔥', labelEn: 'Hot Markets', labelFa: 'بازار داغ' },
  breakout: { emoji: '🚀', labelEn: 'Breakouts', labelFa: 'شکست مقاومت' },
  pullback: { emoji: '📉', labelEn: 'Pullbacks', labelFa: 'اصلاح صعودی' },
  volume: { emoji: '📊', labelEn: 'Volume Spikes', labelFa: 'جهش حجم' },
  liquidation: { emoji: '💥', labelEn: 'Liquidation Zones', labelFa: 'مناطق لیکویید' },
  whale: { emoji: '🐋', labelEn: 'Whale Activity', labelFa: 'نهنگ‌ها' },
  smart_money: { emoji: '💰', labelEn: 'Smart Money', labelFa: 'پول هوشمند' },
  funding_oi: { emoji: '⚡', labelEn: 'Funding / OI', labelFa: 'فاندینگ / OI' },
  volatility: { emoji: '🌪', labelEn: 'Volatility', labelFa: 'نوسان' },
  ai: { emoji: '🤖', labelEn: 'AI Opportunities', labelFa: 'پیشنهاد AI' },
};
