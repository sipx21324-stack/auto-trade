import type {
  ScannerHit,
  ScannerMarketInput,
  ScannerSignal,
} from './scanner.types';

function n(v: unknown, d = 0) {
  const x = Number(v);
  return Number.isFinite(x) ? x : d;
}

function avg(arr: number[]) {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

/**
 * Pure rule engine — MEXC-style movers + CELORAX extensions.
 * No LLM here; AI layer consumes these hits later.
 */
export function runScannerRules(markets: ScannerMarketInput[]): ScannerHit[] {
  const vols = markets.map((m) => m.volumeQuote).filter((v) => v > 0);
  const medianVol = median(vols) || 1;
  const now = Date.now();
  const hits: ScannerHit[] = [];

  for (const m of markets) {
    if (!(m.last > 0) || !(m.volumeQuote >= 0)) continue;
    // Prefer perps; also allow BingX-style symbols
    const isPerp =
      m.symbol.includes('-SWAP-') ||
      /-USDT$/i.test(m.symbol) ||
      /USDT$/i.test(m.symbol);
    if (!isPerp && !m.symbol.includes('/')) continue;

    const signals: ScannerSignal[] = [];
    const reasons: string[] = [];
    const tags: string[] = [];

    const range = m.high24h - m.low24h;
    const nearHigh = m.high24h > 0 && m.last >= m.high24h * 0.997;
    const nearLow = m.low24h > 0 && m.last <= m.low24h * 1.003;
    const pullbackFromHigh =
      m.high24h > 0 ? ((m.high24h - m.last) / m.high24h) * 100 : 0;
    const bounceFromLow =
      m.low24h > 0 ? ((m.last - m.low24h) / m.low24h) * 100 : 0;
    const volRatio = m.volumeQuote / Math.max(medianVol, 1);
    const spark = m.sparkline.filter((x) => x > 0);
    const sparkAvg = avg(spark.slice(0, Math.max(1, spark.length - 3)));
    const recent = spark.length ? spark[spark.length - 1]! : m.last;
    const sparkUp =
      sparkAvg > 0 ? ((recent - sparkAvg) / sparkAvg) * 100 : m.change24hPct;
    const dayRangePct =
      m.last > 0 && range > 0 ? (range / m.last) * 100 : Math.abs(m.change24hPct);

    // Breakout / New High
    if (nearHigh && m.change24hPct >= 1.5 && volRatio >= 1.2) {
      signals.push('breakout');
      reasons.push(
        `Near 24h high (${m.high24h.toFixed(4)}) with volume ${volRatio.toFixed(1)}× median`,
      );
      tags.push('breakout');
    } else if (nearHigh && m.change24hPct >= 0) {
      signals.push('new_high');
      reasons.push('Trading at / near today’s high');
      tags.push('new_high');
    }

    // New Low / Breakdown
    if (nearLow && m.change24hPct <= -1.5) {
      signals.push('new_low');
      reasons.push('Trading at / near today’s low');
      tags.push('breakdown');
    }

    // Rally
    if (m.change24hPct >= 6 && volRatio >= 1.1) {
      signals.push('rally');
      reasons.push(`Strong rally ${m.change24hPct.toFixed(1)}% / 24h`);
      tags.push('rally');
    }

    // Pullback in uptrend (still green or mild red after run-up)
    if (
      pullbackFromHigh >= 3.5 &&
      pullbackFromHigh <= 18 &&
      (m.change24hPct > -3 || bounceFromLow >= 2) &&
      sparkUp > -2
    ) {
      signals.push('pullback');
      reasons.push(
        `Pullback ${pullbackFromHigh.toFixed(1)}% from 24h high while structure holds`,
      );
      tags.push('pullback');
    }

    // Price up / down
    if (m.change24hPct >= 2.5) {
      signals.push('price_up');
      tags.push('price_up');
    } else if (m.change24hPct <= -2.5) {
      signals.push('price_down');
      tags.push('price_down');
    }

    // Volume spike
    if (volRatio >= 2) {
      signals.push('volume_spike');
      reasons.push(`Volume spike ${volRatio.toFixed(1)}× median`);
      tags.push('volume');
    }

    if (m.change24hPct >= 3 && volRatio >= 2) {
      signals.push('high_vol_up');
      tags.push('vol_up');
    }
    if (m.change24hPct <= -3 && volRatio >= 2) {
      signals.push('high_vol_down');
      tags.push('vol_down');
    }

    // Whale proxy — extreme quote volume
    if (volRatio >= 4 || m.volumeQuote >= medianVol * 5) {
      signals.push('whale_flow');
      reasons.push('Abnormally large quote volume (whale-flow proxy)');
      tags.push('whale');
    }

    // Smart money — steady grind + elevated volume, not parabolic dump
    if (
      m.change24hPct >= 2 &&
      m.change24hPct <= 12 &&
      volRatio >= 1.5 &&
      dayRangePct < Math.abs(m.change24hPct) * 2.2
    ) {
      signals.push('smart_money');
      reasons.push('Controlled advance with elevated volume');
      tags.push('smart_money');
    }

    // Liquidation zone proxy — wide range + sharp move
    if (dayRangePct >= 8 && Math.abs(m.change24hPct) >= 5 && volRatio >= 1.3) {
      signals.push('liquidation_zone');
      reasons.push(
        `Wide 24h range ${dayRangePct.toFixed(1)}% — liquidation-cascade risk zone`,
      );
      tags.push('liquidation');
    }

    // Funding/OI proxy until live OI feed exists — stress via extreme move + vol
    if (Math.abs(m.change24hPct) >= 7 && volRatio >= 1.8) {
      signals.push('funding_stress');
      reasons.push('Extreme move + volume — funding/OI stress likely');
      tags.push('funding_oi');
    }

    if (dayRangePct >= 6) {
      signals.push('volatility');
      tags.push('volatility');
    }

    if (!signals.length) continue;

    const primarySignal = pickPrimary(signals, m);
    const score = scoreHit(m, signals, volRatio, pullbackFromHigh, dayRangePct);

    hits.push({
      symbol: m.symbol,
      underlying: m.underlying,
      displayName: m.displayName,
      iconUrl: m.iconUrl,
      last: m.last,
      change24hPct: m.change24hPct,
      high24h: m.high24h,
      low24h: m.low24h,
      volumeQuote: m.volumeQuote,
      signals: [...new Set(signals)],
      primarySignal,
      score,
      reasons: reasons.slice(0, 4),
      tags: [...new Set(tags)],
      aiScore: null,
      aiBias: null,
      updatedAt: now,
    });
  }

  return hits.sort((a, b) => b.score - a.score);
}

function pickPrimary(
  signals: ScannerSignal[],
  m: ScannerMarketInput,
): ScannerSignal {
  const priority: ScannerSignal[] = [
    'breakout',
    'whale_flow',
    'liquidation_zone',
    'smart_money',
    'volume_spike',
    'rally',
    'pullback',
    'new_high',
    'new_low',
    'funding_stress',
    'high_vol_up',
    'high_vol_down',
    'volatility',
    'price_up',
    'price_down',
  ];
  for (const p of priority) {
    if (signals.includes(p)) return p;
  }
  return m.change24hPct >= 0 ? 'price_up' : 'price_down';
}

function scoreHit(
  m: ScannerMarketInput,
  signals: ScannerSignal[],
  volRatio: number,
  pullbackFromHigh: number,
  dayRangePct: number,
): number {
  let s = Math.abs(m.change24hPct) * 1.4;
  s += Math.min(25, Math.log10(Math.max(10, m.volumeQuote)) * 4);
  s += Math.min(20, volRatio * 3);
  if (signals.includes('breakout')) s += 12;
  if (signals.includes('whale_flow')) s += 10;
  if (signals.includes('smart_money')) s += 8;
  if (signals.includes('pullback')) s += Math.min(10, pullbackFromHigh);
  if (signals.includes('liquidation_zone')) s += Math.min(12, dayRangePct);
  return Number(s.toFixed(2));
}

function median(arr: number[]) {
  if (!arr.length) return 0;
  const a = [...arr].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid]! : (a[mid - 1]! + a[mid]!) / 2;
}

export function filterByCategory(
  hits: ScannerHit[],
  category: string,
): ScannerHit[] {
  const c = category || 'all';
  if (c === 'all') return hits;
  const map: Record<string, (h: ScannerHit) => boolean> = {
    hot: (h) => h.score >= 28 || Math.abs(h.change24hPct) >= 5,
    breakout: (h) =>
      h.signals.includes('breakout') || h.signals.includes('new_high'),
    pullback: (h) => h.signals.includes('pullback'),
    volume: (h) =>
      h.signals.includes('volume_spike') ||
      h.signals.includes('high_vol_up') ||
      h.signals.includes('high_vol_down'),
    liquidation: (h) => h.signals.includes('liquidation_zone'),
    whale: (h) => h.signals.includes('whale_flow'),
    smart_money: (h) => h.signals.includes('smart_money'),
    funding_oi: (h) => h.signals.includes('funding_stress'),
    volatility: (h) => h.signals.includes('volatility'),
    ai: (h) => (h.aiScore ?? 0) >= 70 || h.score >= 35,
  };
  const fn = map[c];
  return fn ? hits.filter(fn) : hits;
}
