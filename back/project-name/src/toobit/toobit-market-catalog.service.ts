import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
  forwardRef,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdir, writeFile } from 'fs/promises';
import { extname, join } from 'path';
import { Repository, In } from 'typeorm';
import { BingxService } from '../bingx/bingx.service';
import { MexcService } from '../mexc/mexc.service';
import { ToobitService } from './toobit.service';
import { BrokerMarketService } from '../markets/broker-market.service';
import { CoinInfoService } from '../markets/coin-info.service';
import {
  classifyCryptoSector,
  type CryptoSectorId,
} from '../markets/crypto-sectors';
import {
  classifyForexTier,
  type ForexTier,
} from '../markets/tradfi-normalize';
import { ToobitFuturesMarket } from './toobit-futures-market.entity';
import { ToobitFuturesTicker } from './toobit-futures-ticker.entity';
import { ToobitCandle } from './toobit-candle.entity';
import { resolveMarketIconUrl } from './market-icon';
import {
  downloadIconToUploads,
  fetchCoinGeckoIcon,
  probeIconUrl,
  tradfiIconFallback,
  writeMonogramSvg,
} from './icon-enrich';
import {
  applyTaxonomyToEntity,
  classifyMarketTaxonomy,
  mergeCategoryTags,
} from '../markets/market-taxonomy';
import { UpdateFuturesMarketDto } from './dto/update-futures-market.dto';
import { RedisService } from '../redis/redis.service';
import { OpenRouterService } from '../ai/openrouter.service';

function iconEnrichDelay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export type MarketOverviewRow = {
  symbol: string;
  status: string;
  underlying: string;
  quoteAsset: string;
  assetClass: string;
  quoteMarket?: string;
  categories: string[];
  forexTier: ForexTier | null;
  cryptoSector: CryptoSectorId | null;
  metalKind?: string | null;
  commodityKind?: string | null;
  taxonomySource?: string | null;
  iconUrl: string | null;
  displayName: string | null;
  inverse: boolean;
  contractMultiplier: number;
  last: number | null;
  change24hPct: number | null;
  high24h: number | null;
  low24h: number | null;
  volumeQuote: number | null;
  sparkline: number[];
};

@Injectable()
export class ToobitMarketCatalogService implements OnModuleInit {
  private readonly logger = new Logger(ToobitMarketCatalogService.name);
  private syncingMarkets = false;
  private syncingTickers = false;
  private syncingCandles = false;
  private candleCursor = 0;
  /** Skip BingX candle polls until this epoch ms (rate-limit cooldown). */
  private candleRateLimitedUntil = 0;

  constructor(
    private readonly bingx: BingxService,
    private readonly toobit: ToobitService,
    private readonly mexc: MexcService,
    private readonly redis: RedisService,
    private readonly ai: OpenRouterService,
    @InjectRepository(ToobitFuturesMarket)
    private readonly marketRepo: Repository<ToobitFuturesMarket>,
    @InjectRepository(ToobitFuturesTicker)
    private readonly tickerRepo: Repository<ToobitFuturesTicker>,
    @InjectRepository(ToobitCandle)
    private readonly candleRepo: Repository<ToobitCandle>,
    @Optional()
    @Inject(forwardRef(() => BrokerMarketService))
    private readonly brokers?: BrokerMarketService,
    @Optional()
    private readonly coins?: CoinInfoService,
  ) {}

  async onModuleInit() {
    // Warm catalog shortly after boot (don't block startup).
    setTimeout(() => {
      void this.syncMarkets().catch((e) =>
        this.logger.warn(`Initial market sync failed: ${(e as Error).message}`),
      );
    }, 4_000);
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async cronSyncMarkets() {
    await this.syncMarkets();
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async cronSyncTickers() {
    await this.syncTickers();
  }

  /** Rotate through TRADING symbols and backfill 1h candles. */
  @Cron(CronExpression.EVERY_30_SECONDS)
  async cronSyncCandlesBatch() {
    await this.syncCandlesBatch(12);
  }

  async syncMarkets(): Promise<{ upserted: number }> {
    if (this.syncingMarkets) return { upserted: 0 };
    this.syncingMarkets = true;
    try {
      const live = await this.bingx.listFuturesMarkets();
      const existing = await this.marketRepo.find();
      const prevBySym = new Map(existing.map((m) => [m.symbol, m]));

      let seed = new Map<
        string,
        { categories: string[]; assetClass: string }
      >();
      try {
        seed =
          (await this.brokers?.getFuturesCategorySeedMap()) ??
          new Map();
      } catch {
        /* optional */
      }

      const rows = live.contracts.map((c) => {
        const prev = prevBySym.get(c.symbol);
        const entity = new ToobitFuturesMarket();
        entity.symbol = c.symbol;
        entity.status = c.status;
        entity.underlying = c.underlying;
        entity.quoteAsset = c.quoteAsset;
        entity.marginToken = c.marginToken;
        entity.inverse = c.inverse;
        entity.indexName = c.index;
        entity.contractMultiplier = c.contractMultiplier;
        entity.isRwa = c.isRwa;
        entity.rwaType = c.rwaType;
        entity.assetClass = c.assetClass;
        entity.closingStartTime = c.closingStartTime;
        entity.closingEndTime = c.closingEndTime;

        // Preserve admin overrides
        entity.iconCustom = prev?.iconCustom ?? false;
        entity.displayName = prev?.displayName ?? null;
        entity.description = prev?.description ?? null;
        entity.website = prev?.website ?? null;
        entity.visible = prev?.visible ?? true;
        entity.adminNote = prev?.adminNote ?? null;
        entity.taxonomyLocked = prev?.taxonomyLocked ?? false;
        entity.iconUrl =
          prev?.iconCustom && prev.iconUrl
            ? prev.iconUrl
            : resolveMarketIconUrl(c.underlying, c.assetClass);

        const base = String(c.underlying || '').toUpperCase();
        const quote = String(c.quoteAsset || 'USDT').toUpperCase();
        const fromBroker =
          seed.get(`${base}|${quote}`) ||
          seed.get(`${base}|USDT`) ||
          seed.get(base);

        if (entity.taxonomyLocked && prev) {
          entity.categories = prev.categories;
          entity.assetClass = prev.assetClass;
          entity.quoteMarket = prev.quoteMarket;
          entity.cryptoSector = prev.cryptoSector;
          entity.forexTier = prev.forexTier;
          entity.metalKind = prev.metalKind;
          entity.commodityKind = prev.commodityKind;
          entity.taxonomySource = prev.taxonomySource;
        } else {
          const cats = mergeCategoryTags(
            c.categories,
            prev?.categories,
            fromBroker?.categories,
          );
          applyTaxonomyToEntity(
            entity,
            classifyMarketTaxonomy({
              symbol: c.symbol,
              baseAsset: c.underlying,
              quoteAsset: c.quoteAsset,
              assetClass: fromBroker?.assetClass || c.assetClass,
              categories: cats,
              displayName: prev?.displayName ?? c.displayName,
              taxonomySource: 'merged',
            }),
          );
        }

        return entity;
      });
      if (rows.length) {
        await this.marketRepo.save(rows, { chunk: 100 });
      }
      // Drop previous exchange symbols (e.g. old Toobit) not on BingX anymore.
      const liveSet = new Set(rows.map((r) => r.symbol));
      const stale = existing.filter((m) => !liveSet.has(m.symbol));
      if (stale.length) {
        await this.marketRepo.remove(stale);
        this.logger.log(`Removed ${stale.length} stale futures markets`);
      }
      this.logger.log(`Synced ${rows.length} BingX futures markets (+taxonomy)`);
      return { upserted: rows.length };
    } finally {
      this.syncingMarkets = false;
    }
  }

  async syncTickers(): Promise<{ upserted: number }> {
    if (this.syncingTickers) return { upserted: 0 };
    this.syncingTickers = true;
    try {
      let symbols = (
        await this.marketRepo.find({
          where: { status: 'TRADING' },
          select: { symbol: true },
          take: 400,
        })
      ).map((m) => m.symbol);

      if (!symbols.length) {
        const live = await this.bingx.listFuturesMarkets();
        symbols = live.contracts
          .filter((c) => c.status === 'TRADING')
          .map((c) => c.symbol)
          .slice(0, 400);
      }

      type TickerSnap = {
        last: number;
        change24hPct: number;
        high: number;
        low: number;
        volumeQuote: number;
        venue: string;
      };

      const [bingxBulk, toobitBulk] = await Promise.all([
        this.bingx.getTickers24hBulk().catch(() => null),
        this.toobit.getFuturesTickers24hBulk().catch(() => null),
      ]);
      const bingxBySym = new Map<string, TickerSnap>();
      for (const t of bingxBulk ?? []) {
        bingxBySym.set(t.symbol.toUpperCase(), {
          last: t.last,
          change24hPct: t.change24hPct,
          high: t.high,
          low: t.low,
          volumeQuote: t.volumeQuote,
          venue: 'bingx',
        });
      }
      const toobitBySym = new Map<string, TickerSnap>();
      for (const t of toobitBulk ?? []) {
        toobitBySym.set(t.symbol.toUpperCase(), {
          last: t.last,
          change24hPct: t.change24hPct,
          high: t.high,
          low: t.low,
          volumeQuote: t.volumeQuote,
          venue: 'toobit',
        });
      }

      const entities: ToobitFuturesTicker[] = [];
      const redisJobs: Array<{
        aliases: string[];
        snap: TickerSnap;
      }> = [];
      const batchSize = 10;

      for (let i = 0; i < symbols.length; i += batchSize) {
        const slice = symbols.slice(i, i + batchSize);
        await Promise.all(
          slice.map(async (sym) => {
            try {
              const route = await this.brokers
                ?.resolveQuoteRoute(sym)
                .catch(() => null);
              const venue = route?.venue ?? 'bingx';
              const exchangeSymbol = (
                route?.exchangeSymbol ?? sym
              ).toUpperCase();

              let snap: TickerSnap | undefined;
              if (venue === 'toobit') {
                snap = toobitBySym.get(exchangeSymbol);
              } else if (venue === 'mexc') {
                try {
                  const mt = await this.mexc.getContractTicker(exchangeSymbol);
                  snap = {
                    last: Number(mt.last) || 0,
                    change24hPct: Number(mt.change24hPct) || 0,
                    high: Number(mt.high) || 0,
                    low: Number(mt.low) || 0,
                    volumeQuote: Number(mt.volumeQuote) || 0,
                    venue: 'mexc',
                  };
                } catch {
                  return;
                }
              } else {
                snap =
                  bingxBySym.get(exchangeSymbol) ??
                  bingxBySym.get(sym.toUpperCase());
                if (!snap) {
                  try {
                    const bt = await this.bingx.getSwapTicker(exchangeSymbol);
                    snap = {
                      last: bt.last,
                      change24hPct: bt.change24hPct,
                      high: bt.high,
                      low: bt.low,
                      volumeQuote: bt.volumeQuote,
                      venue: 'bingx',
                    };
                  } catch {
                    return;
                  }
                }
              }

              if (!snap || !(snap.last > 0)) return;

              const existing = await this.tickerRepo.findOne({
                where: { symbol: sym },
              });
              const row = existing ?? new ToobitFuturesTicker();
              row.symbol = sym;
              row.last = snap.last;
              row.change24hPct = snap.change24hPct;
              row.high24h = snap.high;
              row.low24h = snap.low;
              row.volumeQuote = snap.volumeQuote;
              if (!row.sparkline) row.sparkline = null;
              entities.push(row);

              redisJobs.push({
                aliases: [
                  sym,
                  exchangeSymbol,
                  ...(route?.cacheSymbols ?? []),
                ],
                snap,
              });
            } catch {
              /* skip */
            }
          }),
        );
      }

      if (entities.length) {
        await this.tickerRepo.save(entities, { chunk: 80 });
      }

      await Promise.all(
        redisJobs.map((job) =>
          this.redis.setMarketTickAliases(job.aliases, {
            last: job.snap.last,
            mark: job.snap.last,
            high: job.snap.high,
            low: job.snap.low,
            change24hPct: job.snap.change24hPct,
            volumeQuote: job.snap.volumeQuote,
            venue: job.snap.venue,
          }),
        ),
      );

      return { upserted: entities.length };
    } finally {
      this.syncingTickers = false;
    }
  }

  async syncCandlesBatch(
    batch = 10,
    opts?: { preferThin?: boolean },
  ): Promise<{ attempted: number; filled: number }> {
    if (this.syncingCandles) return { attempted: 0, filled: 0 };
    if (Date.now() < this.candleRateLimitedUntil) {
      return { attempted: 0, filled: 0 };
    }
    this.syncingCandles = true;
    let filled = 0;
    try {
      const markets = await this.marketRepo.find({
        where: { status: 'TRADING' },
        select: { symbol: true },
        order: { symbol: 'ASC' },
      });
      if (!markets.length) return { attempted: 0, filled: 0 };

      let slice: string[] = [];
      if (opts?.preferThin !== false) {
        const thin = (await this.candleRepo
          .createQueryBuilder('c')
          .select('c.symbol', 'symbol')
          .addSelect('COUNT(*)', 'cnt')
          .where("c.interval = '1h'")
          .groupBy('c.symbol')
          .having('COUNT(*) < :min', { min: 12 })
          .orderBy('COUNT(*)', 'ASC')
          .limit(batch)
          .getRawMany()) as Array<{ symbol: string; cnt: string }>;
        slice = thin.map((t) => String(t.symbol).toUpperCase());
        if (slice.length < batch) {
          const withCandles = new Set(
            (
              await this.candleRepo
                .createQueryBuilder('c')
                .select('DISTINCT c.symbol', 'symbol')
                .where("c.interval = '1h'")
                .getRawMany()
            ).map((r: { symbol: string }) => String(r.symbol).toUpperCase()),
          );
          for (const m of markets) {
            if (slice.length >= batch) break;
            if (!withCandles.has(m.symbol.toUpperCase())) slice.push(m.symbol);
          }
        }
      }
      if (slice.length < batch) {
        const start = this.candleCursor % markets.length;
        for (let i = 0; slice.length < batch && i < markets.length; i++) {
          const sym = markets[(start + i) % markets.length].symbol;
          if (!slice.includes(sym)) slice.push(sym);
        }
        this.candleCursor = (start + batch) % markets.length;
      }

      // Keep batches small so we don't trip BingX 109415/109429
      const capped = slice.slice(0, Math.min(batch, 4));
      for (const symbol of capped) {
        try {
          if (await this.syncOneSymbolCandles(symbol)) filled += 1;
        } catch (e) {
          const msg = (e as Error).message || '';
          this.logger.debug(`Candle sync ${symbol}: ${msg}`);
          if (/109429|109415|too many|rate.?limit/i.test(msg)) {
            this.candleRateLimitedUntil = Date.now() + 15 * 60_000;
            this.logger.warn(
              `Candle sync paused 15m after BingX rate-limit (${symbol})`,
            );
            break;
          }
        }
      }
      return { attempted: capped.length, filled };
    } finally {
      this.syncingCandles = false;
    }
  }

  /** Admin: backfill symbols with &lt;24×1h bars first. */
  async backfillIncompleteCandles(limit = 80): Promise<{
    attempted: number;
    filled: number;
  }> {
    const lim = Math.min(200, Math.max(1, Number(limit) || 80));
    return this.syncCandlesBatch(lim, { preferThin: true });
  }

  private async syncOneSymbolCandles(symbol: string): Promise<boolean> {
    const route = await this.brokers
      ?.resolveQuoteRoute(symbol)
      .catch(() => null);
    const venue = route?.venue ?? 'bingx';
    const exchangeSymbol = route?.exchangeSymbol ?? symbol;

    const intervals: Array<{ id: string; limit: number }> = [
      { id: '1m', limit: 120 },
      { id: '5m', limit: 120 },
      { id: '1h', limit: 168 },
    ];

    let wroteAny = false;
    let sparkSource: Array<{ close: number; volume: number }> = [];

    for (const iv of intervals) {
      let bars: Array<{
        time: number;
        open: number;
        high: number;
        low: number;
        close: number;
        volume: number;
      }> = [];
      try {
        if (venue === 'toobit') {
          bars = await this.toobit.getKlines({
            symbol: exchangeSymbol,
            interval: iv.id,
            limit: iv.limit,
          });
        } else if (venue === 'mexc') {
          bars = await this.mexc.getKlines({
            symbol: exchangeSymbol,
            interval: iv.id,
            limit: iv.limit,
          });
        } else {
          bars = await this.bingx.getKlines({
            symbol: exchangeSymbol,
            interval: iv.id,
            limit: iv.limit,
          });
        }
      } catch (e) {
        const msg = (e as Error).message || '';
        this.logger.debug(`Candle ${iv.id} ${symbol}: ${msg}`);
        // BingX IP ban / rate-limit — abort remaining intervals for this symbol
        if (
          /109429|109415|too many|rate.?limit/i.test(msg)
        ) {
          throw e;
        }
        continue;
      }
      if (!bars.length) continue;
      wroteAny = true;
      if (iv.id === '1h') sparkSource = bars;

      for (const b of bars) {
        const timeSec = Math.floor(b.time > 1e12 ? b.time / 1000 : b.time);
        const existing = await this.candleRepo.findOne({
          where: { symbol, interval: iv.id, time: timeSec as any },
        });
        if (existing) {
          existing.open = b.open;
          existing.high = b.high;
          existing.low = b.low;
          existing.close = b.close;
          existing.volume = b.volume;
          await this.candleRepo.save(existing);
        } else {
          await this.candleRepo.save({
            symbol,
            interval: iv.id,
            time: timeSec as any,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
            volume: b.volume,
          });
        }
      }
    }

    if (!wroteAny) return false;

    const sparkBars = sparkSource.length
      ? sparkSource
      : [];
    const sparkline = sparkBars.map((b) => b.close).slice(-24);
    const volSum = sparkBars.reduce((a, b) => a + (b.volume || 0), 0);
    let tick = await this.tickerRepo.findOne({ where: { symbol } });
    if (!tick) {
      tick = new ToobitFuturesTicker();
      tick.symbol = symbol;
      tick.last = sparkBars[sparkBars.length - 1]?.close ?? 0;
      tick.change24hPct = 0;
      tick.high24h = 0;
      tick.low24h = 0;
      tick.volumeQuote = 0;
    }
    if (sparkline.length) tick.sparkline = sparkline;
    if (!(tick.last > 0) && sparkBars.length) {
      tick.last = sparkBars[sparkBars.length - 1]!.close;
    }
    if (!(tick.volumeQuote > 0) && volSum > 0) tick.volumeQuote = volSum;
    await this.tickerRepo.save(tick);

    if (tick.last > 0) {
      void this.redis.setMarketTickAliases(
        [symbol, exchangeSymbol, ...(route?.cacheSymbols ?? [])],
        {
          last: tick.last,
          mark: tick.last,
          high: tick.high24h,
          low: tick.low24h,
          change24hPct: tick.change24hPct,
          volumeQuote: tick.volumeQuote,
          venue,
        },
      );
    }
    return true;
  }

  /**
   * Public markets overview — DB-first with live exchangeInfo fallback.
   */
  async getOverview(params?: {
    assetClass?: string;
    status?: string;
    q?: string;
    limit?: number;
  }): Promise<{
    count: number;
    source: 'db' | 'live';
    updatedAt: string | null;
    assetClasses: Record<string, number>;
    rows: MarketOverviewRow[];
  }> {
    const status = (params?.status ?? 'TRADING').toUpperCase();
    const assetClass = params?.assetClass?.toLowerCase();
    const q = params?.q?.trim().toUpperCase() ?? '';
    const limit = Math.min(2000, Math.max(1, Number(params?.limit ?? 500) || 500));

    let markets = await this.marketRepo.find({
      order: { symbol: 'ASC' },
    });

    let source: 'db' | 'live' = 'db';
    if (!markets.length) {
      source = 'live';
      const live = await this.bingx.listFuturesMarkets();
      markets = live.contracts.map((c) => {
        const m = new ToobitFuturesMarket();
        m.symbol = c.symbol;
        m.status = c.status;
        m.underlying = c.underlying;
        m.quoteAsset = c.quoteAsset;
        m.marginToken = c.marginToken;
        m.inverse = c.inverse;
        m.indexName = c.index;
        m.contractMultiplier = c.contractMultiplier;
        m.categories = c.categories;
        m.isRwa = c.isRwa;
        m.rwaType = c.rwaType;
        m.assetClass = c.assetClass;
        m.iconUrl = resolveMarketIconUrl(c.underlying, c.assetClass);
        return m;
      });
      // Fire-and-forget persist
      void this.syncMarkets().catch(() => undefined);
    }

    let filtered = markets.filter((m) => {
      if (m.visible === false) return false;
      if (status !== 'ALL' && m.status !== status) return false;
      if (assetClass && assetClass !== 'all' && m.assetClass !== assetClass) {
        return false;
      }
      if (!q) return true;
      const name = (m.displayName ?? '').toUpperCase();
      return (
        m.symbol.includes(q) ||
        m.underlying.toUpperCase().includes(q) ||
        (m.indexName ?? '').toUpperCase().includes(q) ||
        name.includes(q)
      );
    });

    const assetClasses: Record<string, number> = {};
    for (const m of markets) {
      if (m.visible === false) continue;
      if (status !== 'ALL' && m.status !== status) continue;
      assetClasses[m.assetClass] =
        (assetClasses[m.assetClass] ?? 0) + 1;
    }

    // Prefer highest volume when no search — load tickers for the full result set
    const symbolsForTickers = filtered.map((m) => m.symbol).slice(0, limit);
    const tickers =
      symbolsForTickers.length > 0
        ? await this.tickerRepo.find({
            where: { symbol: In(symbolsForTickers) },
          })
        : [];
    const tickMap = new Map(tickers.map((t) => [t.symbol, t]));

    filtered = filtered
      .sort((a, b) => {
        const va = tickMap.get(a.symbol)?.volumeQuote ?? 0;
        const vb = tickMap.get(b.symbol)?.volumeQuote ?? 0;
        return vb - va || a.symbol.localeCompare(b.symbol);
      })
      .slice(0, limit);

    const rows: MarketOverviewRow[] = filtered.map((m) => {
      const t = tickMap.get(m.symbol);
      const forexTier: ForexTier | null =
        (m.forexTier as ForexTier | null) ??
        (m.assetClass === 'forex'
          ? classifyForexTier(m.underlying, m.quoteAsset)
          : null);
      const cryptoSector: CryptoSectorId | null =
        (m.cryptoSector as CryptoSectorId | null) ??
        (m.assetClass === 'crypto'
          ? classifyCryptoSector(m.categories)
          : null);
      return {
        symbol: m.symbol,
        status: m.status,
        underlying: m.underlying,
        quoteAsset: m.quoteAsset,
        assetClass: m.assetClass,
        quoteMarket: m.quoteMarket ?? 'USDT',
        categories: m.categories ?? [],
        forexTier,
        cryptoSector,
        metalKind: m.metalKind ?? null,
        commodityKind: m.commodityKind ?? null,
        taxonomySource: m.taxonomySource ?? null,
        iconUrl: m.iconUrl,
        displayName: m.displayName ?? null,
        inverse: m.inverse,
        contractMultiplier: m.contractMultiplier,
        last: t?.last && t.last > 0 ? t.last : null,
        change24hPct:
          t?.change24hPct != null && Number.isFinite(t.change24hPct)
            ? t.change24hPct
            : null,
        high24h: t?.high24h && t.high24h > 0 ? t.high24h : null,
        low24h: t?.low24h && t.low24h > 0 ? t.low24h : null,
        volumeQuote:
          t?.volumeQuote && t.volumeQuote > 0 ? t.volumeQuote : null,
        sparkline: Array.isArray(t?.sparkline) ? t!.sparkline! : [],
      };
    });

    const newest = tickers.reduce<Date | null>((acc, t) => {
      if (!t.updatedAt) return acc;
      if (!acc || t.updatedAt > acc) return t.updatedAt;
      return acc;
    }, null);

    return {
      count: rows.length,
      source,
      updatedAt: newest ? newest.toISOString() : null,
      assetClasses,
      rows,
    };
  }

  /** Admin: full futures catalog with editable meta from DB (sync if empty). */
  async listAdminFutures() {
    let markets = await this.marketRepo.find({ order: { symbol: 'ASC' } });
    if (!markets.length) {
      await this.syncMarkets();
      markets = await this.marketRepo.find({ order: { symbol: 'ASC' } });
    }

    const catSet = new Set<string>();
    const assetClasses: Record<string, number> = {};
    const contracts = markets.map((m) => {
      (m.categories ?? []).forEach((c) => catSet.add(c));
      assetClasses[m.assetClass] = (assetClasses[m.assetClass] ?? 0) + 1;
      const defaultIcon = resolveMarketIconUrl(m.underlying, m.assetClass);
      return {
        symbol: m.symbol,
        status: m.status,
        underlying: m.underlying,
        quoteAsset: m.quoteAsset,
        marginToken: m.marginToken,
        inverse: m.inverse,
        index: m.indexName,
        contractMultiplier: m.contractMultiplier,
        categories: m.categories ?? [],
        isRwa: m.isRwa,
        rwaType: m.rwaType,
        assetClass: m.assetClass,
        closingStartTime: m.closingStartTime,
        closingEndTime: m.closingEndTime,
        iconUrl: m.iconUrl ?? defaultIcon,
        displayName: m.displayName,
        description: m.description,
        website: m.website,
        visible: m.visible,
        iconCustom: m.iconCustom,
        hasCustomName: Boolean(m.displayName?.trim()),
        hasCustomIcon: m.iconCustom,
        adminNote: m.adminNote,
      };
    });

    return {
      count: contracts.length,
      serverTime: null as number | null,
      categories: [...catSet].sort(),
      assetClasses,
      contracts,
    };
  }

  async getFuturesDetail(symbolRaw: string) {
    const symbol = decodeURIComponent(String(symbolRaw || '')).trim().toUpperCase();
    if (!symbol) throw new NotFoundException('Invalid symbol');

    let m = await this.marketRepo.findOne({ where: { symbol } });
    if (!m) {
      await this.syncMarkets();
      m = await this.marketRepo.findOne({ where: { symbol } });
    }
    if (!m) throw new NotFoundException(`Futures market ${symbol} not found`);

    const defaultIcon = resolveMarketIconUrl(m.underlying, m.assetClass);
    return {
      symbol: m.symbol,
      status: m.status,
      underlying: m.underlying,
      quoteAsset: m.quoteAsset,
      marginToken: m.marginToken,
      inverse: m.inverse,
      index: m.indexName,
      contractMultiplier: m.contractMultiplier,
      categories: m.categories ?? [],
      isRwa: m.isRwa,
      rwaType: m.rwaType,
      assetClass: m.assetClass,
      closingStartTime: m.closingStartTime,
      closingEndTime: m.closingEndTime,
      displayName: m.displayName,
      iconUrl: m.iconCustom ? m.iconUrl : null,
      resolvedIconUrl: m.iconUrl ?? defaultIcon,
      defaultIconUrl: defaultIcon,
      iconCustom: m.iconCustom,
      description: m.description,
      website: m.website,
      visible: m.visible,
      adminNote: m.adminNote,
      updatedAt: m.updatedAt,
    };
  }

  /**
   * Public futures market detail — visible markets only, no admin fields.
   * Includes live ticker snapshot when available.
   */
  async getPublicFuturesDetail(symbolRaw: string) {
    const detail = await this.getFuturesDetail(symbolRaw);
    if (detail.visible === false) {
      throw new NotFoundException(`Futures market ${detail.symbol} not found`);
    }

    const tick = await this.tickerRepo.findOne({
      where: { symbol: detail.symbol },
    });

    // Prefer broker_markets enriched coin + trading rules when available
    let broker: Awaited<
      ReturnType<BrokerMarketService['getDetail']>
    > | null = null;
    try {
      const key = `fut:${detail.underlying}/${detail.quoteAsset || 'USDT'}`;
      broker = (await this.brokers?.getDetail(key)) ?? null;
    } catch {
      broker = null;
    }

    return {
      symbol: detail.symbol,
      status: detail.status,
      underlying: detail.underlying,
      quoteAsset: detail.quoteAsset,
      marginToken: detail.marginToken,
      inverse: detail.inverse,
      index: detail.index,
      contractMultiplier: detail.contractMultiplier,
      categories: detail.categories,
      isRwa: detail.isRwa,
      rwaType: detail.rwaType,
      assetClass: detail.assetClass,
      displayName: detail.displayName ?? broker?.displayName ?? null,
      iconUrl: detail.resolvedIconUrl ?? broker?.iconUrl ?? null,
      description:
        broker?.descriptionFa ||
        broker?.description ||
        detail.description ||
        null,
      descriptionFa: broker?.descriptionFa ?? null,
      descriptionEn: broker?.descriptionEn ?? null,
      shortTagline: broker?.shortTagline ?? null,
      website: broker?.website ?? detail.website ?? null,
      whitepaperUrl: broker?.whitepaperUrl ?? null,
      twitterUrl: broker?.twitterUrl ?? null,
      telegramUrl: broker?.telegramUrl ?? null,
      explorerUrl: broker?.explorerUrl ?? null,
      coinFundamentals: broker?.coinFundamentals ?? null,
      tradingRules: broker?.tradingRules ?? {
        contract: `${detail.underlying}${detail.quoteAsset}`,
        contractType: 'Perpetual Futures',
        settlementCurrency: detail.quoteAsset || 'USDT',
        sourceOfIndexPrice: 'BINANCE, OKX, BYBIT',
        pricePrecision: null,
        minTickSize: null,
        minTradeAmount: detail.contractMultiplier || null,
        minTradeValue: 2,
        qtyPrecision: null,
        fundingIntervalHours: 8,
        maxLeverage: 125,
        contractMultiplier: detail.contractMultiplier,
        inverse: detail.inverse,
        unrealizedPnlFormula: {
          long: 'Position size × (mark price − entry price)',
          short: 'Position size × (entry price − mark price)',
        },
        closedPnlFormula: {
          long: 'Position size × (avg close − entry price)',
          short: 'Position size × (entry price − avg close)',
        },
      },
      last: tick?.last && tick.last > 0 ? tick.last : null,
      change24hPct:
        tick?.change24hPct != null && Number.isFinite(tick.change24hPct)
          ? tick.change24hPct
          : null,
      high24h: tick?.high24h && tick.high24h > 0 ? tick.high24h : null,
      low24h: tick?.low24h && tick.low24h > 0 ? tick.low24h : null,
      volumeQuote:
        tick?.volumeQuote && tick.volumeQuote > 0 ? tick.volumeQuote : null,
      sparkline: Array.isArray(tick?.sparkline) ? tick!.sparkline! : [],
      updatedAt: detail.updatedAt,
    };
  }

  async updateFuturesMarket(symbolRaw: string, dto: UpdateFuturesMarketDto) {
    const symbol = decodeURIComponent(String(symbolRaw || '')).trim().toUpperCase();
    let m = await this.marketRepo.findOne({ where: { symbol } });
    if (!m) {
      await this.syncMarkets();
      m = await this.marketRepo.findOne({ where: { symbol } });
    }
    if (!m) throw new NotFoundException(`Futures market ${symbol} not found`);

    if (dto.displayName !== undefined) {
      m.displayName = dto.displayName?.trim() || null;
    }
    if (dto.iconUrl !== undefined) {
      const v = dto.iconUrl?.trim() || null;
      m.iconUrl = v;
      m.iconCustom = Boolean(v);
      if (!v) {
        m.iconUrl = resolveMarketIconUrl(m.underlying, m.assetClass);
        m.iconCustom = false;
      }
    }
    if (dto.description !== undefined) {
      m.description = dto.description?.trim() || null;
    }
    if (dto.website !== undefined) {
      m.website = dto.website?.trim() || null;
    }
    if (dto.visible !== undefined) {
      m.visible = Boolean(dto.visible);
    }
    if (dto.adminNote !== undefined) {
      m.adminNote = dto.adminNote?.trim() || null;
    }

    return this.marketRepo.save(m);
  }

  async saveFuturesIcon(
    symbolRaw: string,
    file: { buffer: Buffer; originalname: string; mimetype?: string },
  ) {
    const symbol = decodeURIComponent(String(symbolRaw || '')).trim().toUpperCase();
    let m = await this.marketRepo.findOne({ where: { symbol } });
    if (!m) {
      await this.syncMarkets();
      m = await this.marketRepo.findOne({ where: { symbol } });
    }
    if (!m) throw new NotFoundException(`Futures market ${symbol} not found`);
    if (!file?.buffer?.length) throw new NotFoundException('No file uploaded');

    const ext =
      extname(file.originalname || '').toLowerCase() ||
      (file.mimetype?.includes('png')
        ? '.png'
        : file.mimetype?.includes('webp')
          ? '.webp'
          : file.mimetype?.includes('jpeg') || file.mimetype?.includes('jpg')
            ? '.jpg'
            : '.png');
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext)
      ? ext
      : '.png';

    const dir = join(process.cwd(), 'uploads', 'futures-icons');
    await mkdir(dir, { recursive: true });
    const safeName = symbol.replace(/[^A-Z0-9_-]/gi, '_').toLowerCase();
    const filename = `${safeName}-${Date.now()}${safeExt}`;
    await writeFile(join(dir, filename), file.buffer);

    const iconUrl = `/uploads/futures-icons/${filename}`;
    m.iconUrl = iconUrl;
    m.iconCustom = true;
    await this.marketRepo.save(m);
    try {
      await this.brokers?.applyFuturesIconEnrichment({
        baseAsset: m.underlying,
        toobitSymbol: m.symbol,
        iconUrl,
        force: true,
      });
    } catch (err) {
      this.logger.warn(
        `broker icon sync after upload ${symbol}: ${(err as Error).message}`,
      );
    }
    this.logger.log(`Futures icon uploaded for ${symbol}: ${iconUrl}`);
    return { symbol: m.symbol, iconUrl, iconCustom: true };
  }

  /**
   * Fill missing / broken futures icons via CoinGecko + DeepSeek (OpenRouter).
   * Writes to ToobitFuturesMarket AND BrokerMarket/CoinInfo (admin list source).
   * Only updates rows where iconCustom=false so manual uploads are preserved.
   */
  async enrichFuturesIcons(opts?: {
    limit?: number;
    useAi?: boolean;
    assetClass?: string;
  }): Promise<{
    scanned: number;
    processed: number;
    updated: number;
    brokerUpdated: number;
    aiUsed: number;
    skipped: number;
    failed: number;
    remaining: number;
    model: string | null;
    samples: Array<{ symbol: string; iconUrl: string; source: string }>;
    note: string;
  }> {
    const limit = Math.min(120, Math.max(1, Number(opts?.limit) || 40));
    const useAi = opts?.useAi !== false;
    const assetClassFilter = opts?.assetClass?.trim().toLowerCase() || null;

    const qb = this.marketRepo
      .createQueryBuilder('m')
      .where('m.iconCustom = :fc', { fc: false })
      .orderBy('m.symbol', 'ASC')
      .take(500);
    if (assetClassFilter) {
      qb.andWhere('m.assetClass = :ac', { ac: assetClassFilter });
    }
    const candidates = await qb.getMany();

    let updated = 0;
    let brokerUpdated = 0;
    let aiUsed = 0;
    let skipped = 0;
    let failed = 0;
    let processed = 0;
    const samples: Array<{ symbol: string; iconUrl: string; source: string }> =
      [];
    const needAi: ToobitFuturesMarket[] = [];

    const persist = async (
      m: ToobitFuturesMarket,
      iconUrl: string,
      source: string,
      name?: string,
    ) => {
      const safeName = m.symbol.replace(/[^A-Z0-9_-]/gi, '_').toLowerCase();
      let localUrl = iconUrl;
      if (iconUrl.startsWith('http')) {
        if (!(await probeIconUrl(iconUrl))) return;
        const mirrored = await downloadIconToUploads(iconUrl, safeName);
        if (!mirrored) return;
        localUrl = mirrored;
      } else if (!iconUrl.startsWith('/uploads/')) {
        return;
      }
      m.iconUrl = localUrl;
      m.iconCustom = true;
      if (name && !m.displayName?.trim()) m.displayName = name;
      await this.marketRepo.save(m);
      updated++;
      try {
        await this.coins?.upsertManual(m.underlying, {
          iconUrl: localUrl,
          name: name || undefined,
        });
      } catch {
        /* optional */
      }
      try {
        const r = await this.brokers?.applyFuturesIconEnrichment({
          baseAsset: m.underlying,
          toobitSymbol: m.symbol,
          iconUrl: localUrl,
          displayName: name,
        });
        brokerUpdated += r?.brokerUpdated ?? 0;
      } catch (err) {
        this.logger.warn(
          `broker icon sync ${m.symbol}: ${(err as Error).message}`,
        );
      }
      if (samples.length < 12) {
        samples.push({ symbol: m.symbol, iconUrl: localUrl, source });
      }
    };

    for (const m of candidates) {
      if (updated >= limit) break;
      processed++;

      if (m.assetClass === 'crypto' || m.assetClass === 'other') {
        const cg = await fetchCoinGeckoIcon(m.underlying);
        if (cg?.iconUrl && (await probeIconUrl(cg.iconUrl))) {
          await persist(m, cg.iconUrl, 'coingecko', cg.name);
          await iconEnrichDelay(280);
          continue;
        }
      }

      const tradfi = tradfiIconFallback(m.underlying, m.assetClass);
      if (tradfi && (await probeIconUrl(tradfi))) {
        await persist(m, tradfi, 'tradfi');
        continue;
      }

      const current =
        m.iconUrl || resolveMarketIconUrl(m.underlying, m.assetClass);
      if (current?.startsWith('/uploads/')) {
        skipped++;
        continue;
      }
      if (current && (await probeIconUrl(current))) {
        await persist(m, current, m.iconUrl ? 'mirror' : 'cdn');
        continue;
      }
      needAi.push(m);
    }

    if (useAi && needAi.length && this.ai.isConfigured && updated < limit) {
      const batchSize = 8;
      for (let i = 0; i < needAi.length && updated < limit; i += batchSize) {
        const batch = needAi.slice(i, i + batchSize);
        const filled = await this.aiResolveIconsBatch(batch);
        aiUsed += filled.aiCalls;
        for (const hit of filled.results) {
          if (updated >= limit) break;
          const m = batch.find((x) => x.symbol === hit.symbol);
          if (!m || !hit.iconUrl) {
            failed++;
            continue;
          }
          if (!(await probeIconUrl(hit.iconUrl))) {
            failed++;
            continue;
          }
          await persist(m, hit.iconUrl, 'ai', hit.name);
        }
        await iconEnrichDelay(400);
      }
    } else if (useAi && needAi.length && !this.ai.isConfigured) {
      this.logger.warn(
        'AI icon enrich skipped — OPENROUTER_API_KEY / DEEPSEEK_API_KEY missing',
      );
    }

    for (const m of needAi) {
      if (updated >= limit) break;
      if (m.iconUrl?.startsWith('/uploads/')) continue;
      try {
        const safeName = m.symbol.replace(/[^A-Z0-9_-]/gi, '_').toLowerCase();
        const local = await writeMonogramSvg(
          m.displayName || m.underlying,
          safeName,
        );
        await persist(m, local, 'monogram');
      } catch {
        failed++;
      }
    }

    const remaining = Math.max(
      0,
      candidates.length - updated - skipped,
    );

    return {
      scanned: candidates.length,
      processed,
      updated,
      brokerUpdated,
      aiUsed,
      skipped,
      failed,
      remaining,
      model: this.ai.isConfigured ? this.ai.model : null,
      samples,
      note:
        'Logos mirrored to /uploads/futures-icons. Click Enrich again for remaining.',
    };
  }

  private async aiResolveIconsBatch(
    markets: ToobitFuturesMarket[],
  ): Promise<{
    aiCalls: number;
    results: Array<{ symbol: string; iconUrl: string; name?: string }>;
  }> {
    const payload = markets.map((m) => ({
      symbol: m.symbol,
      underlying: m.underlying,
      assetClass: m.assetClass,
      quoteAsset: m.quoteAsset,
    }));

    try {
      const res = await this.ai.chat(
        [
          {
            role: 'system',
            content:
              'You enrich exchange market logos. Reply with strict JSON only. Prefer real HTTPS image URLs (CoinGecko assets.coingecko.com, flagcdn.com, or well-known CDNs). Never invent private URLs.',
          },
          {
            role: 'user',
            content: `Find logo icon URLs for these futures underlyings.
Return JSON:
{"items":[{"symbol":"EXACT_SYMBOL","iconUrl":"https://...","name":"optional display name","coingeckoId":"optional"}]}
Markets:
${JSON.stringify(payload)}`,
          },
        ],
        {
          maxTokens: 1200,
          temperature: 0.1,
          responseFormat: { type: 'json_object' },
        },
      );

      const parsed = JSON.parse(res.content) as {
        items?: Array<{
          symbol?: string;
          iconUrl?: string;
          name?: string;
        }>;
      };
      const results: Array<{ symbol: string; iconUrl: string; name?: string }> =
        [];
      for (const item of parsed.items ?? []) {
        const symbol = String(item.symbol || '').trim().toUpperCase();
        const iconUrl = String(item.iconUrl || '').trim();
        if (!symbol || !/^https?:\/\//i.test(iconUrl)) continue;
        results.push({
          symbol,
          iconUrl,
          name: item.name?.trim() || undefined,
        });
      }
      return { aiCalls: 1, results };
    } catch (err) {
      this.logger.warn(`AI icon batch failed: ${(err as Error).message}`);
      return { aiCalls: 1, results: [] };
    }
  }

  /**
   * Admin audit: which desk-catalog symbols have chart/ticker/volume rows
   * in DB (toobit_candles + toobit_futures_tickers). Desk charts still use
   * live BingX klines — this reports the sparkline/history cache only.
   */
  async getChartDataCompleteness(params?: {
    assetClass?: string;
    status?: string;
  }): Promise<{
    criteria: {
      completeMin1hBars: number;
      completeMinSparkline: number;
      note: string;
    };
    summary: {
      total: number;
      complete: number;
      partial: number;
      missing: number;
      withTicker: number;
      withVolume: number;
      with1hCandles: number;
      with5mCandles: number;
      totalCandleRows: number;
      intervals: string[];
    };
    rows: Array<{
      symbol: string;
      underlying: string;
      quoteAsset: string;
      assetClass: string;
      status: string;
      visible: boolean;
      level: 'complete' | 'partial' | 'missing';
      missing: string[];
      ticker: {
        has: boolean;
        last: number | null;
        volumeQuote: number | null;
        change24hPct: number | null;
        sparklineLen: number;
        updatedAt: string | null;
      };
      candles: {
        intervals: string[];
        bars1h: number;
        bars5m: number;
        barsTotal: number;
        volume1hSum: number;
        oldest1h: number | null;
        newest1h: number | null;
        coverageHours1h: number | null;
      };
    }>;
  }> {
    const completeMin1hBars = 12;
    const completeMinSparkline = 12;
    const assetClass = params?.assetClass?.toLowerCase();
    const status = (params?.status ?? 'TRADING').toUpperCase();

    let markets = await this.marketRepo.find({ order: { symbol: 'ASC' } });
    if (status !== 'ALL') {
      markets = markets.filter((m) => m.status === status);
    }
    if (assetClass && assetClass !== 'all') {
      markets = markets.filter((m) => m.assetClass === assetClass);
    }

    const tickers = await this.tickerRepo.find();
    const tickMap = new Map(tickers.map((t) => [t.symbol.toUpperCase(), t]));

    type Agg = {
      interval: string;
      cnt: string;
      vol: string;
      oldest: string;
      newest: string;
    };
    const aggs = (await this.candleRepo
      .createQueryBuilder('c')
      .select('c.symbol', 'symbol')
      .addSelect('c.interval', 'interval')
      .addSelect('COUNT(*)', 'cnt')
      .addSelect('COALESCE(SUM(c.volume), 0)', 'vol')
      .addSelect('MIN(c.time)', 'oldest')
      .addSelect('MAX(c.time)', 'newest')
      .groupBy('c.symbol')
      .addGroupBy('c.interval')
      .getRawMany()) as Array<Agg & { symbol: string }>;

    const bySym = new Map<
      string,
      {
        intervals: string[];
        bars1h: number;
        bars5m: number;
        barsTotal: number;
        volume1hSum: number;
        oldest1h: number | null;
        newest1h: number | null;
      }
    >();
    const intervalSet = new Set<string>();
    let totalCandleRows = 0;

    for (const a of aggs) {
      const sym = String(a.symbol ?? '').toUpperCase();
      const iv = String(a.interval ?? '');
      const cnt = Number(a.cnt) || 0;
      const vol = Number(a.vol) || 0;
      const oldest = Number(a.oldest) || 0;
      const newest = Number(a.newest) || 0;
      intervalSet.add(iv);
      totalCandleRows += cnt;
      const cur = bySym.get(sym) ?? {
        intervals: [],
        bars1h: 0,
        bars5m: 0,
        barsTotal: 0,
        volume1hSum: 0,
        oldest1h: null as number | null,
        newest1h: null as number | null,
      };
      if (!cur.intervals.includes(iv)) cur.intervals.push(iv);
      cur.barsTotal += cnt;
      if (iv === '1h') {
        cur.bars1h = cnt;
        cur.volume1hSum = vol;
        cur.oldest1h = oldest > 0 ? oldest : null;
        cur.newest1h = newest > 0 ? newest : null;
      }
      if (iv === '5m' || iv === '5') cur.bars5m = cnt;
      bySym.set(sym, cur);
    }

    const rows = markets.map((m) => {
      const sym = m.symbol.toUpperCase();
      const t = tickMap.get(sym);
      const c = bySym.get(sym);
      const sparklineLen = Array.isArray(t?.sparkline) ? t!.sparkline!.length : 0;
      const last = t?.last != null && t.last > 0 ? t.last : null;
      const volumeQuote =
        t?.volumeQuote != null && Number.isFinite(t.volumeQuote)
          ? t.volumeQuote
          : null;
      const bars1h = c?.bars1h ?? 0;
      const bars5m = c?.bars5m ?? 0;
      const coverageHours1h =
        c?.oldest1h != null && c?.newest1h != null && c.newest1h >= c.oldest1h
          ? Math.round((c.newest1h - c.oldest1h) / 3600) + 1
          : null;

      const missing: string[] = [];
      if (!(last != null && last > 0)) missing.push('ticker.last');
      const hasTickerVol = volumeQuote != null && volumeQuote > 0;
      const hasCandleVol = (c?.volume1hSum ?? 0) > 0;
      if (!hasTickerVol && !hasCandleVol) missing.push('ticker.volume');
      if (sparklineLen < completeMinSparkline) missing.push('ticker.sparkline');
      if (bars1h < completeMin1hBars) missing.push('candles.1h');
      if (bars5m <= 0) missing.push('candles.5m');

      // Complete = live last + sparkline + ≥24×1h bars.
      // 5m is never stored (informational only).
      // Quote volume is often 0 from BingX for thin/new markets — accept candle Σ volume.
      const coreMissing = missing.filter((x) => x !== 'candles.5m');
      const effectiveMissing = coreMissing.filter((x) => {
        if (x !== 'ticker.volume') return true;
        // Soft: volume optional when price + 1h history are healthy
        return !(last != null && last > 0 && bars1h >= completeMin1hBars);
      });

      let level: 'complete' | 'partial' | 'missing' = 'missing';
      if (effectiveMissing.length === 0) level = 'complete';
      else if (bars1h > 0 || (last != null && last > 0) || sparklineLen > 0) {
        level = 'partial';
      }

      return {
        symbol: m.symbol,
        underlying: m.underlying,
        quoteAsset: m.quoteAsset,
        assetClass: m.assetClass,
        status: m.status,
        visible: m.visible !== false,
        level,
        missing,
        ticker: {
          has: Boolean(t),
          last,
          volumeQuote,
          change24hPct:
            t?.change24hPct != null && Number.isFinite(t.change24hPct)
              ? t.change24hPct
              : null,
          sparklineLen,
          updatedAt: t?.updatedAt ? t.updatedAt.toISOString() : null,
        },
        candles: {
          intervals: c?.intervals ?? [],
          bars1h,
          bars5m,
          barsTotal: c?.barsTotal ?? 0,
          volume1hSum: c?.volume1hSum ?? 0,
          oldest1h: c?.oldest1h ?? null,
          newest1h: c?.newest1h ?? null,
          coverageHours1h,
        },
      };
    });

    rows.sort((a, b) => {
      const rank = { missing: 0, partial: 1, complete: 2 };
      const d = rank[a.level] - rank[b.level];
      if (d !== 0) return d;
      return a.symbol.localeCompare(b.symbol);
    });

    return {
      criteria: {
        completeMin1hBars,
        completeMinSparkline,
        note:
          'Desk charts use live venue klines. DB caches 1h bars for sparklines. complete = ticker.last + sparkline≥12 + ≥12×1h (5m not stored; quote volume optional when history is healthy). New/thin listings often only have ~12–24h from the exchange.',
      },
      summary: {
        total: rows.length,
        complete: rows.filter((r) => r.level === 'complete').length,
        partial: rows.filter((r) => r.level === 'partial').length,
        missing: rows.filter((r) => r.level === 'missing').length,
        withTicker: rows.filter((r) => r.ticker.has && r.ticker.last != null).length,
        withVolume: rows.filter(
          (r) => r.ticker.volumeQuote != null && r.ticker.volumeQuote > 0,
        ).length,
        with1hCandles: rows.filter((r) => r.candles.bars1h > 0).length,
        with5mCandles: rows.filter((r) => r.candles.bars5m > 0).length,
        totalCandleRows,
        intervals: [...intervalSet].sort(),
      },
      rows,
    };
  }

  /**
   * Desk-chart fallback when live BingX/Toobit klines fail or are rate-limited.
   * Candle `time` is stored in seconds — returned as ms for the TV datafeed.
   * When only coarser TF exists (e.g. 1h) but 5m was requested, expand into
   * aligned stub bars so TradingView accepts the series.
   */
  async getDbKlines(params: {
    symbol: string;
    interval: string;
    limit?: number;
    /** End open-time in ms or seconds */
    endTime?: number;
  }): Promise<
    Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>
  > {
    const symbol = String(params.symbol || '')
      .trim()
      .toUpperCase();
    if (!symbol) return [];
    const interval = String(params.interval || '1h');
    const limit = Math.min(
      1000,
      Math.max(1, Number(params.limit ?? 300) || 300),
    );
    let endSec: number | undefined;
    if (params.endTime != null && params.endTime > 0) {
      endSec =
        params.endTime > 1e12
          ? Math.floor(params.endTime / 1000)
          : Math.floor(params.endTime);
    }

    const periodMs = (iv: string): number => {
      const map: Record<string, number> = {
        '1m': 60_000,
        '3m': 180_000,
        '5m': 300_000,
        '15m': 900_000,
        '30m': 1_800_000,
        '1h': 3_600_000,
        '2h': 7_200_000,
        '4h': 14_400_000,
        '6h': 21_600_000,
        '12h': 43_200_000,
        '1d': 86_400_000,
      };
      return map[iv] ?? 300_000;
    };

    const toBars = (
      rows: ToobitCandle[],
    ): Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }> =>
      rows
        .map((r) => {
          const t = Number(r.time);
          return {
            time: t > 1e12 ? t : t * 1000,
            open: Number(r.open),
            high: Number(r.high),
            low: Number(r.low),
            close: Number(r.close),
            volume: Number(r.volume) || 0,
          };
        })
        .filter((b) => b.time > 0 && b.close > 0)
        .sort((a, b) => a.time - b.time);

    /** Expand e.g. 1h → twelve 5m stubs so TV resolution grid accepts bars. */
    const expandToTarget = (
      source: ReturnType<typeof toBars>,
      sourceIv: string,
      targetIv: string,
    ) => {
      const srcMs = periodMs(sourceIv);
      const tgtMs = periodMs(targetIv);
      if (!(srcMs > tgtMs) || srcMs % tgtMs !== 0) return source;
      const steps = Math.floor(srcMs / tgtMs);
      const out: ReturnType<typeof toBars> = [];
      for (const b of source) {
        const volShare = b.volume / steps;
        for (let i = 0; i < steps; i++) {
          out.push({
            time: b.time + i * tgtMs,
            open: i === 0 ? b.open : b.close,
            high: b.high,
            low: b.low,
            close: b.close,
            volume: volShare,
          });
        }
      }
      return out.slice(-limit);
    };

    const tryIntervals = [
      interval,
      ...(interval === '5m' || interval === '5' ? ['1m', '15m', '1h'] : []),
      ...(interval === '1m' ? ['5m', '15m', '1h'] : []),
      ...(interval === '15m' ? ['5m', '1h'] : []),
      ...(interval !== '1h' && interval !== '1d' ? ['1h'] : []),
    ];
    const seen = new Set<string>();

    for (const iv of tryIntervals) {
      if (seen.has(iv)) continue;
      seen.add(iv);
      const qb = this.candleRepo
        .createQueryBuilder('c')
        .where('UPPER(c.symbol) = :symbol', { symbol })
        .andWhere('c.interval = :iv', { iv })
        .orderBy('c.time', 'DESC')
        .take(iv === interval ? limit : Math.min(limit, 200));
      if (endSec != null) {
        qb.andWhere('c.time <= :endSec', { endSec });
      }
      const rows = await qb.getMany();
      if (!rows.length) continue;
      const bars = toBars(rows);
      if (iv === interval) return bars.slice(-limit);
      return expandToTarget(bars, iv, interval);
    }
    return [];
  }
}
