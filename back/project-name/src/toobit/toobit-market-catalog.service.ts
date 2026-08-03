import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdir, writeFile } from 'fs/promises';
import { extname, join } from 'path';
import { In, Repository } from 'typeorm';
import { ToobitService } from './toobit.service';
import { ToobitFuturesMarket } from './toobit-futures-market.entity';
import { ToobitFuturesTicker } from './toobit-futures-ticker.entity';
import { ToobitCandle } from './toobit-candle.entity';
import { resolveMarketIconUrl } from './market-icon';
import { UpdateFuturesMarketDto } from './dto/update-futures-market.dto';

export type MarketOverviewRow = {
  symbol: string;
  status: string;
  underlying: string;
  quoteAsset: string;
  assetClass: string;
  categories: string[];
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

  constructor(
    private readonly toobit: ToobitService,
    @InjectRepository(ToobitFuturesMarket)
    private readonly marketRepo: Repository<ToobitFuturesMarket>,
    @InjectRepository(ToobitFuturesTicker)
    private readonly tickerRepo: Repository<ToobitFuturesTicker>,
    @InjectRepository(ToobitCandle)
    private readonly candleRepo: Repository<ToobitCandle>,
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
      const live = await this.toobit.listFuturesMarkets();
      const existing = await this.marketRepo.find();
      const prevBySym = new Map(existing.map((m) => [m.symbol, m]));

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
        entity.categories = c.categories;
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
        entity.iconUrl =
          prev?.iconCustom && prev.iconUrl
            ? prev.iconUrl
            : resolveMarketIconUrl(c.underlying, c.assetClass);

        return entity;
      });
      if (rows.length) {
        await this.marketRepo.save(rows, { chunk: 100 });
      }
      this.logger.log(`Synced ${rows.length} Toobit futures markets`);
      return { upserted: rows.length };
    } finally {
      this.syncingMarkets = false;
    }
  }

  async syncTickers(): Promise<{ upserted: number }> {
    if (this.syncingTickers) return { upserted: 0 };
    this.syncingTickers = true;
    try {
      // Prefer trading contracts; fall back to any cached rows.
      let symbols = (
        await this.marketRepo.find({
          where: { status: 'TRADING' },
          select: { symbol: true },
          take: 400,
        })
      ).map((m) => m.symbol);

      if (!symbols.length) {
        const live = await this.toobit.listFuturesMarkets();
        symbols = live.contracts
          .filter((c) => c.status === 'TRADING')
          .map((c) => c.symbol)
          .slice(0, 400);
      }

      type TickerSnap = {
        symbol: string;
        last: number;
        change24hPct: number;
        high: number;
        low: number;
        volumeQuote: number;
      };

      // Try bulk ticker endpoint first (no symbol → all).
      const bulk = await this.toobit.getTickers24hBulk().catch(() => null);
      const bySym = new Map<string, TickerSnap>();
      if (bulk?.length) {
        for (const t of bulk) bySym.set(t.symbol.toUpperCase(), t);
      }

      const needFetch = symbols.filter((s) => !bySym.has(s.toUpperCase()));
      // Cap concurrent REST if bulk missed futures symbols
      const batchSize = 8;
      for (let i = 0; i < needFetch.length; i += batchSize) {
        const slice = needFetch.slice(i, i + batchSize);
        await Promise.all(
          slice.map(async (sym) => {
            try {
              const t = await this.toobit.getSpotTicker(sym);
              bySym.set(sym.toUpperCase(), {
                symbol: t.symbol,
                last: t.last,
                change24hPct: t.change24hPct,
                high: t.high,
                low: t.low,
                volumeQuote: t.volumeQuote,
              });
            } catch {
              /* skip */
            }
          }),
        );
      }

      const entities: ToobitFuturesTicker[] = [];
      for (const sym of symbols) {
        const t = bySym.get(sym.toUpperCase());
        if (!t || !(t.last > 0)) continue;
        const existing = await this.tickerRepo.findOne({
          where: { symbol: sym },
        });
        const row = existing ?? new ToobitFuturesTicker();
        row.symbol = sym;
        row.last = t.last;
        row.change24hPct = t.change24hPct;
        row.high24h = t.high;
        row.low24h = t.low;
        row.volumeQuote = t.volumeQuote;
        // Keep previous sparkline until candle sync refreshes it
        if (!row.sparkline) row.sparkline = null;
        entities.push(row);
      }
      if (entities.length) {
        await this.tickerRepo.save(entities, { chunk: 80 });
      }
      return { upserted: entities.length };
    } finally {
      this.syncingTickers = false;
    }
  }

  async syncCandlesBatch(batch = 10): Promise<void> {
    if (this.syncingCandles) return;
    this.syncingCandles = true;
    try {
      const markets = await this.marketRepo.find({
        where: { status: 'TRADING' },
        select: { symbol: true },
        order: { symbol: 'ASC' },
      });
      if (!markets.length) return;

      const start = this.candleCursor % markets.length;
      const slice: string[] = [];
      for (let i = 0; i < batch; i++) {
        slice.push(markets[(start + i) % markets.length].symbol);
      }
      this.candleCursor = (start + batch) % markets.length;

      for (const symbol of slice) {
        try {
          const bars = await this.toobit.getKlines({
            symbol,
            interval: '1h',
            limit: 24,
          });
          if (!bars.length) continue;

          for (const b of bars) {
            const timeSec = Math.floor(b.time > 1e12 ? b.time / 1000 : b.time);
            const existing = await this.candleRepo.findOne({
              where: { symbol, interval: '1h', time: timeSec as any },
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
                interval: '1h',
                time: timeSec as any,
                open: b.open,
                high: b.high,
                low: b.low,
                close: b.close,
                volume: b.volume,
              });
            }
          }

          const sparkline = bars.map((b) => b.close);
          let tick = await this.tickerRepo.findOne({ where: { symbol } });
          if (!tick) {
            tick = new ToobitFuturesTicker();
            tick.symbol = symbol;
            tick.last = bars[bars.length - 1].close;
            tick.change24hPct = 0;
            tick.high24h = 0;
            tick.low24h = 0;
            tick.volumeQuote = 0;
          }
          tick.sparkline = sparkline;
          await this.tickerRepo.save(tick);
        } catch (e) {
          this.logger.debug(
            `Candle sync ${symbol}: ${(e as Error).message}`,
          );
        }
      }
    } finally {
      this.syncingCandles = false;
    }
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
      const live = await this.toobit.listFuturesMarkets();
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
      return {
        symbol: m.symbol,
        status: m.status,
        underlying: m.underlying,
        quoteAsset: m.quoteAsset,
        assetClass: m.assetClass,
        categories: m.categories ?? [],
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
      displayName: detail.displayName,
      iconUrl: detail.resolvedIconUrl,
      description: detail.description,
      website: detail.website,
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
    this.logger.log(`Futures icon uploaded for ${symbol}: ${iconUrl}`);
    return { symbol: m.symbol, iconUrl, iconCustom: true };
  }
}
