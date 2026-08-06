import { Injectable, Logger } from '@nestjs/common';
import { ToobitMarketCatalogService } from '../toobit/toobit-market-catalog.service';
import { ToobitService } from '../toobit/toobit.service';
import { ScannerService } from '../scanner/scanner.service';
import { NewsService } from '../news/news.service';
import { QuantService } from '../quant/quant.service';
import { KnowledgeService } from '../ai/vector/knowledge.service';

export type AiStrategyPackSummaryChip = {
  id: string;
  label: string;
  ok: boolean;
  detail?: string;
};

export type AiStrategyContextPack = {
  symbol: string;
  leanSymbol: string;
  base: string;
  identity: Record<string, unknown> | null;
  tape: Record<string, unknown> | null;
  scanner: Record<string, unknown> | null;
  news: Record<string, unknown> | null;
  quant: Record<string, unknown> | null;
  knowledge: Array<{ title: string; body: string; score: number }>;
  packSummary: AiStrategyPackSummaryChip[];
  /** Compact JSON for LLM (~2–4KB). */
  llmJson: Record<string, unknown>;
};

/** BTC-SWAP-USDT → btc_usdt (Lean / Quant LBank style). */
export function toLeanSymbol(futuresSymbol: string): string {
  const u = futuresSymbol.toUpperCase().trim();
  const base = u.replace(/-SWAP-.*$/i, '').replace(/USDT$/i, '') || 'BTC';
  const quote = /-SWAP-USDC$/i.test(u) ? 'usdc' : 'usdt';
  return `${base.toLowerCase()}_${quote}`;
}

export function underlyingBase(futuresSymbol: string): string {
  return (
    futuresSymbol
      .toUpperCase()
      .replace(/-SWAP-.*$/i, '')
      .replace(/USDT$/i, '')
      .replace(/USDC$/i, '') || 'BTC'
  );
}

@Injectable()
export class AiStrategyContextService {
  private readonly logger = new Logger(AiStrategyContextService.name);

  constructor(
    private readonly catalog: ToobitMarketCatalogService,
    private readonly toobit: ToobitService,
    private readonly scanner: ScannerService,
    private readonly news: NewsService,
    private readonly quant: QuantService,
    private readonly knowledge: KnowledgeService,
  ) {}

  private async safeFunding(symbol: string) {
    try {
      return await this.toobit.getFundingRate(symbol);
    } catch {
      return null;
    }
  }

  async buildPack(futuresSymbolRaw: string): Promise<AiStrategyContextPack> {
    const symbol = (futuresSymbolRaw || 'BTC-SWAP-USDT').toUpperCase();
    const leanSymbol = toLeanSymbol(symbol);
    const base = underlyingBase(symbol);

    const settled = await Promise.allSettled([
      this.catalog.getPublicFuturesDetail(symbol),
      this.toobit.getFuturesTicker(symbol).catch(() => null),
      this.toobit.getMarkPrice(symbol).catch(() => null),
      this.safeFunding(symbol),
      this.scanner.scan({
        q: base,
        pageSize: 8,
        enrichAi: false,
        category: 'all',
      }),
      this.scanner.explain(symbol, 'en').catch(() => null),
      this.news.list({ symbol: base, limit: 5, page: 1 } as any),
      this.news.fearGreed(),
      this.quant.buildSnapshot(leanSymbol, '5'),
      this.knowledge.search(`${base} smart money ICT support resistance breakout`, {
        limit: 4,
      }),
    ]);

    const detail = settled[0].status === 'fulfilled' ? settled[0].value : null;
    const ticker = settled[1].status === 'fulfilled' ? settled[1].value : null;
    const mark = settled[2].status === 'fulfilled' ? settled[2].value : null;
    const funding = settled[3].status === 'fulfilled' ? settled[3].value : null;
    const scanRes = settled[4].status === 'fulfilled' ? settled[4].value : null;
    const explain = settled[5].status === 'fulfilled' ? settled[5].value : null;
    const newsList = settled[6].status === 'fulfilled' ? settled[6].value : null;
    const fearGreed = settled[7].status === 'fulfilled' ? settled[7].value : null;
    const snapshot = settled[8].status === 'fulfilled' ? settled[8].value : null;
    const kbHits = settled[9].status === 'fulfilled' ? settled[9].value : [];

    for (let i = 0; i < settled.length; i++) {
      if (settled[i].status === 'rejected') {
        this.logger.warn(
          `pack layer ${i} failed for ${symbol}: ${(settled[i] as PromiseRejectedResult).reason?.message ?? settled[i]}`,
        );
      }
    }

    const hit =
      (scanRes?.rows ?? []).find((r: any) => r.symbol === symbol) ||
      (scanRes?.rows ?? []).find(
        (r: any) => (r.underlying || '').toUpperCase() === base,
      ) ||
      (scanRes?.rows ?? [])[0] ||
      null;

    const identity = detail
      ? {
          symbol: detail.symbol,
          underlying: detail.underlying,
          displayName: detail.displayName,
          assetClass: detail.assetClass,
          maxLeverage: detail.tradingRules?.maxLeverage ?? null,
          description:
            detail.descriptionFa ||
            detail.descriptionEn ||
            detail.description ||
            detail.shortTagline ||
            null,
          marketCapRank: detail.coinFundamentals?.marketCapRank ?? null,
        }
      : null;

    const tape = {
      last: ticker?.last ?? detail?.last ?? null,
      change24hPct: ticker?.change24hPct ?? detail?.change24hPct ?? null,
      high24h: ticker?.high ?? detail?.high24h ?? null,
      low24h: ticker?.low ?? detail?.low24h ?? null,
      volumeQuote: ticker?.volumeQuote ?? detail?.volumeQuote ?? null,
      mark: typeof mark === 'number' ? mark : null,
      fundingRate:
        funding && typeof funding === 'object'
          ? (funding as { rate?: number }).rate ?? null
          : null,
    };

    const scanner = hit
      ? {
          symbol: hit.symbol,
          primarySignal: hit.primarySignal,
          score: hit.score,
          signals: hit.signals?.slice?.(0, 6) ?? hit.signals,
          reasons: (hit.reasons ?? []).slice(0, 4),
          aiBias: hit.aiBias ?? null,
          explanation: explain?.explanation
            ? {
                headline: explain.explanation.headline,
                bias: explain.explanation.bias,
                confidence: explain.explanation.confidence,
                risk: explain.explanation.risk,
              }
            : null,
        }
      : null;

    const newsItems = (newsList?.items ?? []).slice(0, 5).map((a: any) => ({
      title: a.title,
      sentiment: a.sentiment,
      importance: a.importance,
      publishedAt: a.publishedAt,
    }));

    const news = {
      headlines: newsItems,
      fearGreed: fearGreed
        ? {
            value: fearGreed.value,
            classification: fearGreed.classification,
          }
        : null,
    };

    const snap = snapshot as any;
    const quant = snap
      ? {
          nearestSupport: snap.supportResistance?.nearestSupport ?? null,
          nearestResistance: snap.supportResistance?.nearestResistance ?? null,
          supportDistance: snap.supportResistance?.supportDistance ?? null,
          resistanceDistance: snap.supportResistance?.resistanceDistance ?? null,
          atr14: snap.atr?.atr14 ?? null,
          rsi: snap.rsi?.current ?? null,
          ema20: snap.ema?.ema20 ?? null,
          ema50: snap.ema?.ema50 ?? null,
          ema200: snap.ema?.ema200 ?? null,
          macdHist: snap.macd?.histogram ?? null,
          structure: snap.marketStructure
            ? {
                bos: snap.marketStructure.BOS ?? snap.marketStructure.bos,
                choch: snap.marketStructure.CHOCH ?? snap.marketStructure.choch,
              }
            : null,
          htf: snap.higherTimeframeTrend ?? null,
        }
      : null;

    const knowledge = (kbHits ?? []).slice(0, 4).map((h) => ({
      title: h.title,
      body: String(h.body || '').slice(0, 280),
      score: h.score,
    }));

    const packSummary: AiStrategyPackSummaryChip[] = [
      {
        id: 'identity',
        label: 'Coin',
        ok: Boolean(identity),
        detail: identity?.displayName || base,
      },
      {
        id: 'tape',
        label: 'Price',
        ok: tape.last != null,
        detail:
          tape.last != null
            ? `${Number(tape.last).toPrecision(6)} (${Number(tape.change24hPct ?? 0).toFixed(2)}%)`
            : undefined,
      },
      {
        id: 'scanner',
        label: 'Scanner',
        ok: Boolean(scanner),
        detail: scanner
          ? `${scanner.primarySignal} · ${Math.round(Number(scanner.score) || 0)}`
          : undefined,
      },
      {
        id: 'news',
        label: 'News',
        ok: newsItems.length > 0 || fearGreed?.value != null,
        detail:
          fearGreed?.value != null
            ? `F&G ${fearGreed.value}`
            : newsItems.length
              ? `${newsItems.length} headlines`
              : undefined,
      },
      {
        id: 'levels',
        label: 'S/R',
        ok: Boolean(quant?.nearestSupport || quant?.nearestResistance),
        detail:
          quant?.nearestSupport != null || quant?.nearestResistance != null
            ? `S ${quant?.nearestSupport ?? '—'} / R ${quant?.nearestResistance ?? '—'}`
            : undefined,
      },
      {
        id: 'knowledge',
        label: 'Playbook',
        ok: knowledge.length > 0,
        detail: knowledge.length ? `${knowledge.length} notes` : undefined,
      },
    ];

    const llmJson = {
      symbol,
      leanSymbol,
      base,
      identity,
      tape,
      scanner,
      news,
      quant,
      knowledge,
    };

    return {
      symbol,
      leanSymbol,
      base,
      identity,
      tape,
      scanner,
      news,
      quant,
      knowledge,
      packSummary,
      llmJson,
    };
  }
}
