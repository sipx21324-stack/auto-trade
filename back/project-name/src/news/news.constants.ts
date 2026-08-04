export type SeedNewsSource = {
  code: string;
  name: string;
  type: 'rss' | 'api';
  url: string;
  category: string;
  priority: number;
};

/** MVP free sources — no paid API keys required. */
export const MVP_NEWS_SOURCES: SeedNewsSource[] = [
  {
    code: 'google_news_crypto',
    name: 'Google News — Cryptocurrency',
    type: 'rss',
    url: 'https://news.google.com/rss/search?q=cryptocurrency+OR+bitcoin+OR+ethereum&hl=en-US&gl=US&ceid=US:en',
    category: 'crypto',
    priority: 10,
  },
  {
    code: 'google_news_forex',
    name: 'Google News — Forex',
    type: 'rss',
    url: 'https://news.google.com/rss/search?q=forex+OR+%22foreign+exchange%22+OR+USD+EUR&hl=en-US&gl=US&ceid=US:en',
    category: 'forex',
    priority: 20,
  },
  {
    code: 'google_news_stocks',
    name: 'Google News — Stocks',
    type: 'rss',
    url: 'https://news.google.com/rss/search?q=stock+market+OR+equities+OR+S%26P+500&hl=en-US&gl=US&ceid=US:en',
    category: 'stocks',
    priority: 30,
  },
  {
    code: 'coindesk',
    name: 'CoinDesk',
    type: 'rss',
    url: 'https://www.coindesk.com/arc/outboundfeeds/rss/',
    category: 'crypto',
    priority: 40,
  },
  {
    code: 'cointelegraph',
    name: 'Cointelegraph',
    type: 'rss',
    url: 'https://cointelegraph.com/rss',
    category: 'crypto',
    priority: 50,
  },
  {
    code: 'reuters_business',
    name: 'Reuters Business (via Google News)',
    type: 'rss',
    url: 'https://news.google.com/rss/search?q=site:reuters.com+(business+OR+markets+OR+economy+OR+stocks)&hl=en-US&gl=US&ceid=US:en',
    category: 'economy',
    priority: 60,
  },
  {
    code: 'alternative_me',
    name: 'Alternative.me Fear & Greed',
    type: 'api',
    url: 'https://api.alternative.me/fng/?limit=1',
    category: 'sentiment',
    priority: 70,
  },
  {
    code: 'coingecko',
    name: 'CoinGecko Global',
    type: 'api',
    url: 'https://api.coingecko.com/api/v3/global',
    category: 'sentiment',
    priority: 80,
  },
];

export const KNOWN_SYMBOLS: Array<{ symbol: string; aliases: string[] }> = [
  { symbol: 'BTC', aliases: ['bitcoin', 'btc', 'xbt'] },
  { symbol: 'ETH', aliases: ['ethereum', 'ether', 'eth'] },
  { symbol: 'SOL', aliases: ['solana', 'sol'] },
  { symbol: 'XRP', aliases: ['ripple', 'xrp'] },
  { symbol: 'BNB', aliases: ['binance coin', 'bnb'] },
  { symbol: 'DOGE', aliases: ['dogecoin', 'doge'] },
  { symbol: 'ADA', aliases: ['cardano', 'ada'] },
  { symbol: 'AVAX', aliases: ['avalanche', 'avax'] },
  { symbol: 'DOT', aliases: ['polkadot', 'dot'] },
  { symbol: 'LINK', aliases: ['chainlink', 'link'] },
  { symbol: 'USDT', aliases: ['tether', 'usdt'] },
  { symbol: 'USDC', aliases: ['usd coin', 'usdc'] },
];

export const BULLISH_WORDS = [
  'surge',
  'rally',
  'soar',
  'jump',
  'gain',
  'bull',
  'bullish',
  'record high',
  'breakthrough',
  'approval',
  'adopt',
  'inflow',
  'all-time high',
  'ath',
];

export const BEARISH_WORDS = [
  'crash',
  'plunge',
  'drop',
  'fall',
  'bear',
  'bearish',
  'hack',
  'ban',
  'lawsuit',
  'sec',
  'outflow',
  'liquidation',
  'collapse',
  'fraud',
];
