import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ToobitMarketCatalogService } from '../toobit/toobit-market-catalog.service';
import { ModelRouterService } from '../ai/model-router.service';
import { filterByCategory, runScannerRules } from './scanner-rules.engine';
import {
  SCANNER_CATEGORY_META,
  type ScannerCategory,
  type ScannerHit,
  type ScannerMarketInput,
} from './scanner.types';

type CacheEntry = { at: number; hits: ScannerHit[] };

@Injectable()
export class ScannerService {
  private readonly logger = new Logger(ScannerService.name);
  private cache: CacheEntry | null = null;
  private readonly ttlMs = 15_000;
  private aiEnrichInFlight: Promise<void> | null = null;

  constructor(
    private readonly catalog: ToobitMarketCatalogService,
    private readonly models: ModelRouterService,
  ) {}

  categories() {
    return (Object.keys(SCANNER_CATEGORY_META) as ScannerCategory[]).map(
      (id) => ({ id, ...SCANNER_CATEGORY_META[id] }),
    );
  }

  async scan(params?: {
    category?: string;
    limit?: number;
    page?: number;
    pageSize?: number;
    q?: string;
    enrichAi?: boolean;
  }) {
    const category = (params?.category ?? 'all').toLowerCase();
    const pageSize = Math.min(
      200,
      Math.max(
        1,
        Number(params?.pageSize ?? params?.limit ?? 40) || 40,
      ),
    );
    const page = Math.max(1, Number(params?.page ?? 1) || 1);
    const q = params?.q?.trim().toUpperCase() ?? '';

    const hits = await this.getHits(params?.enrichAi !== false);
    let filtered = filterByCategory(hits, category);
    if (q) {
      filtered = filtered.filter(
        (h) =>
          h.symbol.includes(q) ||
          h.underlying.toUpperCase().includes(q) ||
          (h.displayName ?? '').toUpperCase().includes(q),
      );
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;

    return {
      category,
      count: total,
      total,
      page: safePage,
      pageSize,
      totalPages,
      hasNext: safePage < totalPages,
      hasPrev: safePage > 1,
      updatedAt: this.cache?.at ?? Date.now(),
      categories: this.categories(),
      rows: filtered.slice(start, start + pageSize),
    };
  }

  async explain(symbol: string, lang: 'fa' | 'en' = 'fa') {
    const hits = await this.getHits(true);
    const hit =
      hits.find((h) => h.symbol === symbol) ||
      hits.find(
        (h) =>
          h.underlying.toUpperCase() === symbol.toUpperCase() ||
          h.symbol.toUpperCase().includes(symbol.toUpperCase()),
      );
    if (!hit) {
      throw new NotFoundException(`No scanner hit for ${symbol}`);
    }

    const deterministic = this.deterministicExplain(hit, lang);

    const llm = await this.models.json<{
      headline?: string;
      bullets?: string[];
      bias?: 'bullish' | 'bearish' | 'neutral';
      confidence?: number;
      risk?: string;
    }>(
      'analysis',
      lang === 'fa'
        ? `تو تحلیل‌گر مارکت اسکنر CELORAX هستی. فقط JSON برگردان:
{"headline":"...","bullets":["..."],"bias":"bullish|bearish|neutral","confidence":0-100,"risk":"..."}
از داده‌های واقعی استفاده کن؛ حدس نزن. فارسی بنویس.`
        : `You are CELORAX Market Scanner analyst. Return JSON only:
{"headline":"...","bullets":["..."],"bias":"bullish|bearish|neutral","confidence":0-100,"risk":"..."}
Use provided facts only. Be concise.`,
      JSON.stringify({
        symbol: hit.symbol,
        underlying: hit.underlying,
        last: hit.last,
        change24hPct: hit.change24hPct,
        high24h: hit.high24h,
        low24h: hit.low24h,
        volumeQuote: hit.volumeQuote,
        primarySignal: hit.primarySignal,
        signals: hit.signals,
        reasons: hit.reasons,
        score: hit.score,
        aiScore: hit.aiScore,
        aiBias: hit.aiBias,
      }),
      { maxTokens: 500, temperature: 0.2 },
    );

    return {
      symbol: hit.symbol,
      underlying: hit.underlying,
      hit,
      explanation: {
        headline: llm?.headline || deterministic.headline,
        bullets:
          Array.isArray(llm?.bullets) && llm.bullets.length
            ? llm.bullets.slice(0, 6)
            : deterministic.bullets,
        bias: llm?.bias || hit.aiBias || deterministic.bias,
        confidence: Number.isFinite(llm?.confidence)
          ? Math.round(Number(llm!.confidence))
          : deterministic.confidence,
        risk: llm?.risk || deterministic.risk,
        source: llm ? 'ai' : 'rules',
      },
    };
  }

  private async getHits(enrichAi: boolean): Promise<ScannerHit[]> {
    const now = Date.now();
    if (this.cache && now - this.cache.at < this.ttlMs) {
      if (enrichAi) void this.maybeEnrichAi(this.cache.hits);
      return this.cache.hits;
    }

    const overview = await this.catalog.getOverview({
      status: 'TRADING',
      limit: 500,
    });

    const inputs: ScannerMarketInput[] = overview.rows.map((r) => ({
      symbol: r.symbol,
      underlying: r.underlying || r.symbol,
      displayName: r.displayName ?? null,
      iconUrl: r.iconUrl ?? null,
      last: Number(r.last ?? 0),
      change24hPct: Number(r.change24hPct ?? 0),
      high24h: Number(r.high24h ?? 0),
      low24h: Number(r.low24h ?? 0),
      volumeQuote: Number(r.volumeQuote ?? 0),
      sparkline: Array.isArray(r.sparkline) ? r.sparkline.map(Number) : [],
    }));

    const hits = runScannerRules(inputs).map((h) => ({
      ...h,
      ...this.heuristicAi(h),
    }));

    this.cache = { at: now, hits };
    if (enrichAi) void this.maybeEnrichAi(hits);
    return hits;
  }

  private heuristicAi(h: ScannerHit): Pick<ScannerHit, 'aiScore' | 'aiBias'> {
    let score = 48;
    score += Math.min(18, Math.abs(h.change24hPct) * 1.2);
    if (h.signals.includes('breakout')) score += 14;
    if (h.signals.includes('smart_money')) score += 10;
    if (h.signals.includes('whale_flow')) score += 9;
    if (h.signals.includes('volume_spike')) score += 7;
    if (h.signals.includes('pullback')) score += 6;
    if (h.signals.includes('liquidation_zone')) score += 5;
    if (h.signals.includes('rally')) score += 8;
    if (h.signals.includes('new_low') || h.signals.includes('high_vol_down')) {
      score += 4;
    }
    score = Math.max(35, Math.min(98, Math.round(score)));

    let bias: 'bullish' | 'bearish' | 'neutral' = 'neutral';
    if (
      h.change24hPct >= 2.5 ||
      h.signals.includes('breakout') ||
      h.signals.includes('rally') ||
      h.signals.includes('smart_money')
    ) {
      bias = 'bullish';
    } else if (
      h.change24hPct <= -2.5 ||
      h.signals.includes('new_low') ||
      h.signals.includes('high_vol_down')
    ) {
      bias = 'bearish';
    }

    return { aiScore: score, aiBias: bias };
  }

  private async maybeEnrichAi(hits: ScannerHit[]) {
    if (this.aiEnrichInFlight) return this.aiEnrichInFlight;
    // Skip LLM batch if not configured — heuristics already set
    this.aiEnrichInFlight = (async () => {
      try {
        const top = [...hits]
          .sort((a, b) => (b.aiScore ?? 0) - (a.aiScore ?? 0))
          .slice(0, 12);
        if (!top.length) return;
        const packed = top.map((h) => ({
          symbol: h.underlying,
          chg: h.change24hPct,
          signals: h.signals.slice(0, 4),
          reasons: h.reasons.slice(0, 2),
          score: h.score,
        }));
        const res = await this.models.json<{
          picks?: Array<{
            symbol: string;
            aiScore: number;
            bias: 'bullish' | 'bearish' | 'neutral';
          }>;
        }>(
          'analysis',
          `Score these futures movers 0-100 for short-horizon opportunity.
Return JSON: {"picks":[{"symbol":"BTC","aiScore":93,"bias":"bullish"}]}
Only include symbols from the list. Prefer breakout+volume+smart_money.`,
          JSON.stringify(packed),
          { maxTokens: 600, temperature: 0.15 },
        );
        if (!res?.picks?.length) return;
        const by = new Map(
          res.picks.map((p) => [p.symbol.toUpperCase(), p] as const),
        );
        for (const h of hits) {
          const p = by.get(h.underlying.toUpperCase());
          if (!p) continue;
          if (Number.isFinite(p.aiScore)) {
            h.aiScore = Math.max(1, Math.min(99, Math.round(p.aiScore)));
          }
          if (p.bias) h.aiBias = p.bias;
        }
      } catch (err) {
        this.logger.debug(`AI enrich skipped: ${(err as Error).message}`);
      } finally {
        this.aiEnrichInFlight = null;
      }
    })();
    return this.aiEnrichInFlight;
  }

  private deterministicExplain(hit: ScannerHit, lang: 'fa' | 'en') {
    const chg = `${hit.change24hPct >= 0 ? '+' : ''}${hit.change24hPct.toFixed(2)}%`;
    if (lang === 'fa') {
      return {
        headline: `${hit.underlying} در دستهٔ ${hit.primarySignal.replace(/_/g, ' ')}`,
        bullets: [
          ...hit.reasons.slice(0, 3),
          `تغییر ۲۴ساعته ${chg}`,
          `قیمت ${hit.last} · سقف ${hit.high24h} · کف ${hit.low24h}`,
          `سیگنال‌ها: ${hit.signals.join(' · ')}`,
        ].slice(0, 6),
        bias: hit.aiBias ?? 'neutral',
        confidence: hit.aiScore ?? 60,
        risk: 'این خروجی قانون‌محور است؛ ورود بدون مدیریت ریسک توصیه نمی‌شود.',
      };
    }
    return {
      headline: `${hit.underlying} tagged as ${hit.primarySignal.replace(/_/g, ' ')}`,
      bullets: [
        ...hit.reasons.slice(0, 3),
        `24h change ${chg}`,
        `Last ${hit.last} · High ${hit.high24h} · Low ${hit.low24h}`,
        `Signals: ${hit.signals.join(' · ')}`,
      ].slice(0, 6),
      bias: hit.aiBias ?? 'neutral',
      confidence: hit.aiScore ?? 60,
      risk: 'Rule-based output — size risk carefully; not financial advice.',
    };
  }
}
