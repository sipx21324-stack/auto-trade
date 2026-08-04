import { createHash } from 'crypto';

export type ParsedRssItem = {
  title: string;
  link: string;
  publishedAt: Date;
  summary: string | null;
  sourceName: string | null;
  image: string | null;
};

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) =>
      String.fromCharCode(parseInt(h, 16)),
    )
    .trim();
}

function tagValue(block: string, tag: string): string | null {
  const re = new RegExp(
    `<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`,
    'i',
  );
  const m = block.match(re);
  if (!m) return null;
  const v = decodeXmlEntities(m[1]).trim();
  return v || null;
}

function attrValue(block: string, tag: string, attr: string): string | null {
  const re = new RegExp(`<${tag}[^>]*\\s${attr}=["']([^"']+)["'][^>]*/?>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : null;
}

function parseDate(raw: string | null): Date {
  if (!raw) return new Date();
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

/** Minimal RSS 2.0 / Atom item extractor — no extra deps. */
export function parseRssXml(xml: string): ParsedRssItem[] {
  const items: ParsedRssItem[] = [];
  const itemBlocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  const entryBlocks =
    itemBlocks.length > 0
      ? itemBlocks
      : (xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? []);

  for (const block of entryBlocks) {
    const title = tagValue(block, 'title');
    const link =
      tagValue(block, 'link') ??
      attrValue(block, 'link', 'href') ??
      tagValue(block, 'guid');
    if (!title || !link) continue;

    const publishedAt = parseDate(
      tagValue(block, 'pubDate') ??
        tagValue(block, 'published') ??
        tagValue(block, 'updated') ??
        tagValue(block, 'dc:date'),
    );

    const summary =
      tagValue(block, 'description') ??
      tagValue(block, 'summary') ??
      tagValue(block, 'content:encoded') ??
      tagValue(block, 'content');

    const sourceName =
      tagValue(block, 'source') ??
      tagValue(block, 'dc:creator') ??
      tagValue(block, 'author');

    const image =
      attrValue(block, 'media:content', 'url') ??
      attrValue(block, 'media:thumbnail', 'url') ??
      attrValue(block, 'enclosure', 'url');

    items.push({
      title: title.slice(0, 512),
      link: link.slice(0, 1024),
      publishedAt,
      summary: summary ? stripHtml(summary).slice(0, 4000) : null,
      sourceName: sourceName?.slice(0, 128) ?? null,
      image: image?.slice(0, 1024) ?? null,
    });
  }

  return items;
}

export function stripHtml(html: string): string {
  return decodeXmlEntities(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hashUrl(url: string): string {
  const normalized = url.trim().toLowerCase().replace(/\/+$/, '');
  return createHash('sha256').update(normalized).digest('hex');
}

export function detectSymbols(text: string): string[] {
  const lower = text.toLowerCase();
  const found = new Set<string>();
  // Imported lazily to avoid circular deps in tests — inline list used by heuristic.
  const pairs: Array<[string, string[]]> = [
    ['BTC', ['bitcoin', 'btc']],
    ['ETH', ['ethereum', 'ether', ' eth ']],
    ['SOL', ['solana', ' sol ']],
    ['XRP', ['ripple', ' xrp ']],
    ['BNB', ['binance coin', ' bnb ']],
    ['DOGE', ['dogecoin', ' doge ']],
    ['ADA', ['cardano', ' ada ']],
    ['AVAX', ['avalanche', ' avax ']],
    ['DOT', ['polkadot', ' dot ']],
    ['LINK', ['chainlink', ' link ']],
  ];
  for (const [sym, aliases] of pairs) {
    if (aliases.some((a) => lower.includes(a))) found.add(sym);
  }
  const tickers = text.match(/\b[A-Z]{2,6}\b/g) ?? [];
  const allow = new Set(pairs.map(([s]) => s));
  for (const t of tickers) {
    if (allow.has(t)) found.add(t);
  }
  return [...found];
}

export function heuristicSentiment(
  text: string,
): { sentiment: 'bullish' | 'bearish' | 'neutral'; score: number } {
  const lower = text.toLowerCase();
  let bull = 0;
  let bear = 0;
  for (const w of [
    'surge',
    'rally',
    'soar',
    'jump',
    'gain',
    'bull',
    'record high',
    'approval',
    'inflow',
    'ath',
  ]) {
    if (lower.includes(w)) bull += 1;
  }
  for (const w of [
    'crash',
    'plunge',
    'drop',
    'fall',
    'bear',
    'hack',
    'ban',
    'lawsuit',
    'outflow',
    'liquidation',
    'collapse',
    'fraud',
  ]) {
    if (lower.includes(w)) bear += 1;
  }
  if (bull === bear) return { sentiment: 'neutral', score: 0 };
  if (bull > bear) {
    return { sentiment: 'bullish', score: Math.min(1, (bull - bear) / 3) };
  }
  return { sentiment: 'bearish', score: -Math.min(1, (bear - bull) / 3) };
}

export function heuristicImportance(
  text: string,
  symbols: string[],
): 'low' | 'medium' | 'high' | 'critical' {
  const lower = text.toLowerCase();
  if (
    /sec|etf|fed |fomc|hack|ban|lawsuit|all-time high|ath|blackrock/.test(
      lower,
    )
  ) {
    return symbols.length ? 'high' : 'medium';
  }
  if (symbols.length >= 2) return 'medium';
  if (symbols.length === 1) return 'medium';
  return 'low';
}

export function detectCategory(
  text: string,
  fallback: string,
): string {
  const lower = text.toLowerCase();
  if (/forex|fx |currency pair|usd\/|eur\/|gbp\//.test(lower)) return 'forex';
  if (/stock|nasdaq|s&p|equit|dow jones|wall street/.test(lower)) return 'stocks';
  if (/fed |cpi|gdp|unemployment|inflation|interest rate/.test(lower)) {
    return 'economy';
  }
  if (/bitcoin|crypto|ethereum|blockchain|defi|nft|token/.test(lower)) {
    return 'crypto';
  }
  return fallback;
}
