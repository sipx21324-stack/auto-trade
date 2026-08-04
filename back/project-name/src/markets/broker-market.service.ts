import { Injectable, Logger, NotFoundException, Optional, Inject, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BingxService } from '../bingx/bingx.service';
import { MexcService } from '../mexc/mexc.service';
import { ToobitService } from '../toobit/toobit.service';
import { ToobitMarketGateway } from '../toobit/toobit-market.gateway';
import { BrokerMarket } from './broker-market.entity';
import { CoinInfo } from './coin-info.entity';
import { CoinInfoService } from './coin-info.service';
import { ToobitCandle } from '../toobit/toobit-candle.entity';
import { ToobitFuturesTicker } from '../toobit/toobit-futures-ticker.entity';
import {
  ExchangeVenue,
  MarketKind,
  PreferredVenue,
  canonicalKey,
  matchStatusOf,
  parseExchangeSymbol,
  resolveExecutionVenue,
  stripLeveragePrefix,
} from './symbol-normalize';
import {
  classifyForexTier,
  classifyTradFiCode,
  futuresCanonicalKey,
  isFxPairCode,
  normalizeFuturesIdentity,
  type ForexTier,
} from './tradfi-normalize';
import {
  classifyCryptoSector,
  type CryptoSectorId,
} from './crypto-sectors';
import { normalizeFuturesSymbol } from './futures-symbol';

type RawLeg = {
  venue: ExchangeVenue;
  symbol: string;
  status: string;
  base: string;
  quote: string;
  assetClass?: string;
  categories?: string[];
  contractMultiplier?: number;
  inverse?: boolean;
  displayHint?: string;
};

export type QuoteReloadResult = {
  status: 'ok' | 'skipped' | 'error';
  venue: ExchangeVenue | null;
  exchangeSymbol: string | null;
  cacheSymbols: string[];
  bars1h: number;
  last: number | null;
  volumeQuote: number | null;
  error?: string;
};

@Injectable()
export class BrokerMarketService {
  private readonly logger = new Logger(BrokerMarketService.name);
  private syncing = false;
  private readonly defaultVenue: ExchangeVenue;
  private tickerCache: {
    at: number;
    toobit: Map<string, number>;
    bingx: Map<string, number>;
    mexc: Map<string, number>;
  } | null = null;
  private static readonly TICKER_TTL_MS = 20_000;
  /** In-flight quote reloads for admin UI (canonicalKey → startedAt). */
  private readonly quoteReloadBusy = new Map<string, number>();

  constructor(
    @InjectRepository(BrokerMarket)
    private readonly repo: Repository<BrokerMarket>,
    @InjectRepository(ToobitCandle)
    private readonly candleRepo: Repository<ToobitCandle>,
    @InjectRepository(ToobitFuturesTicker)
    private readonly tickerRepo: Repository<ToobitFuturesTicker>,
    private readonly toobit: ToobitService,
    private readonly bingx: BingxService,
    private readonly mexc: MexcService,
    private readonly coins: CoinInfoService,
    @Optional()
    @Inject(forwardRef(() => ToobitMarketGateway))
    private readonly liveGateway: ToobitMarketGateway | undefined,
    config: ConfigService,
  ) {
    const v = (config.get<string>('BROKER_DEFAULT_VENUE') ?? 'toobit')
      .trim()
      .toLowerCase();
    this.defaultVenue =
      v === 'bingx' ? 'bingx' : v === 'mexc' ? 'mexc' : 'toobit';
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async cronSync() {
    await this.syncAll().catch((e) =>
      this.logger.warn(`broker market sync: ${(e as Error).message}`),
    );
  }

  async syncAll(): Promise<{
    spot: number;
    futures: number;
    matched: number;
    toobitOnly: number;
    bingxOnly: number;
    mexcOnly: number;
  }> {
    if (this.syncing) {
      return {
        spot: 0,
        futures: 0,
        matched: 0,
        toobitOnly: 0,
        bingxOnly: 0,
        mexcOnly: 0,
      };
    }
    this.syncing = true;
    try {
      const spot = await this.syncKind('spot');
      const futures = await this.syncKind('futures');
      const all = await this.repo.find({ select: { matchStatus: true } });
      return {
        spot,
        futures,
        matched: all.filter((m) => m.matchStatus === 'matched').length,
        toobitOnly: all.filter((m) => m.matchStatus === 'toobit_only').length,
        bingxOnly: all.filter((m) => m.matchStatus === 'bingx_only').length,
        mexcOnly: all.filter((m) => m.matchStatus === 'mexc_only').length,
      };
    } finally {
      this.syncing = false;
    }
  }

  private async syncKind(kind: MarketKind): Promise<number> {
    const legs = await this.collectLegs(kind);
    const byKey = new Map<
      string,
      {
        base: string;
        quote: string;
        toobit?: RawLeg;
        bingx?: RawLeg;
        mexc?: RawLeg;
      }
    >();

    for (const leg of legs) {
      const key =
        kind === 'futures'
          ? futuresCanonicalKey(leg.base, leg.quote)
          : canonicalKey(kind, leg.base, leg.quote);
      const row = byKey.get(key) ?? {
        base: leg.base,
        quote: isFxPairCode(leg.base) ? 'USD' : leg.quote,
      };
      if (leg.venue === 'toobit') row.toobit = leg;
      else if (leg.venue === 'bingx') row.bingx = leg;
      else row.mexc = leg;
      byKey.set(key, row);
    }

    const prevAll = await this.repo.find({ where: { kind } });
    const prevMap = new Map(prevAll.map((p) => [p.canonicalKey, p]));
    const bases = [...new Set([...byKey.values()].map((v) => v.base))];
    await this.coins.ensureBases(bases);
    const coinMap = await this.coins.getMany(bases);

    const entities: BrokerMarket[] = [];
    for (const [key, g] of byKey) {
      const prev = prevMap.get(key);
      const hasT = Boolean(g.toobit);
      const hasB = Boolean(g.bingx);
      const hasM = Boolean(g.mexc);
      const preferred = (prev?.preferredVenue ?? 'auto') as PreferredVenue;
      const executionVenue = resolveExecutionVenue({
        preferred,
        hasToobit: hasT,
        hasBingx: hasB,
        hasMexc: hasM,
        defaultVenue: this.defaultVenue,
      });

      const sample = g.toobit ?? g.bingx ?? g.mexc!;
      const coin = coinMap.get(stripLeveragePrefix(g.base).toUpperCase());
      const status =
        [g.toobit?.status, g.bingx?.status, g.mexc?.status].find(
          (s) => s === 'TRADING',
        ) ?? sample.status;

      const assetClass = this.pickAssetClass(
        g.toobit?.assetClass,
        g.bingx?.assetClass,
        g.mexc?.assetClass,
        g.base,
        g.quote,
      );
      const categories = [
        ...new Set([
          ...(g.toobit?.categories ?? []),
          ...(g.bingx?.categories ?? []),
          ...(g.mexc?.categories ?? []),
        ]),
      ];

      const entity = new BrokerMarket();
      entity.canonicalKey = key;
      entity.kind = kind;
      entity.baseAsset = g.base;
      entity.quoteAsset = g.quote;
      entity.status = status;
      entity.matchStatus = matchStatusOf(hasT, hasB, hasM);
      entity.toobitSymbol = g.toobit?.symbol ?? null;
      entity.toobitStatus = g.toobit?.status ?? null;
      entity.bingxSymbol = g.bingx?.symbol ?? null;
      entity.bingxStatus = g.bingx?.status ?? null;
      entity.mexcSymbol = g.mexc?.symbol ?? null;
      entity.mexcStatus = g.mexc?.status ?? null;
      entity.preferredVenue = preferred;
      entity.executionVenue = executionVenue;
      entity.assetClass = assetClass;
      entity.categories = categories.length ? categories : sample.categories ?? null;
      entity.contractMultiplier =
        g.toobit?.contractMultiplier ??
        g.bingx?.contractMultiplier ??
        g.mexc?.contractMultiplier ??
        sample.contractMultiplier ??
        0;
      entity.inverse = sample.inverse ?? false;

      entity.iconCustom = prev?.iconCustom ?? false;
      entity.displayName =
        prev?.displayName ??
        coin?.name ??
        sample.displayHint ??
        g.base;
      entity.description = prev?.description ?? coin?.description ?? null;
      entity.website = prev?.website ?? coin?.website ?? null;
      entity.visible = prev?.visible ?? true;
      entity.adminNote = prev?.adminNote ?? null;
      entity.aiEnrichedAt = prev?.aiEnrichedAt ?? null;
      entity.iconUrl =
        prev?.iconCustom && prev.iconUrl
          ? prev.iconUrl
          : coin?.iconUrl ??
            this.coins.cdnGuess(g.base) ??
            prev?.iconUrl ??
            null;

      entities.push(entity);
    }

    if (entities.length) {
      await this.repo.save(entities, { chunk: 100 });
    }

    const liveKeys = new Set(entities.map((e) => e.canonicalKey));
    const stale = prevAll.filter((p) => !liveKeys.has(p.canonicalKey));
    if (stale.length) await this.repo.remove(stale);

    this.logger.log(
      `Synced ${entities.length} ${kind} broker markets (removed ${stale.length} stale)`,
    );
    return entities.length;
  }

  private async collectLegs(kind: MarketKind): Promise<RawLeg[]> {
    const out: RawLeg[] = [];

    if (kind === 'spot') {
      const [t, b, m] = await Promise.all([
        this.toobit.listSpotMarkets().catch((e) => {
          this.logger.warn(`Toobit spot list: ${(e as Error).message}`);
          return { symbols: [] as Awaited<
            ReturnType<ToobitService['listSpotMarkets']>
          >['symbols'] };
        }),
        this.bingx.listSpotMarkets().catch((e) => {
          this.logger.warn(`BingX spot list: ${(e as Error).message}`);
          return { symbols: [] as Awaited<
            ReturnType<BingxService['listSpotMarkets']>
          >['symbols'] };
        }),
        this.mexc.listSpotMarkets().catch((e) => {
          this.logger.warn(`MEXC spot list: ${(e as Error).message}`);
          return { symbols: [] as Awaited<
            ReturnType<MexcService['listSpotMarkets']>
          >['symbols'] };
        }),
      ]);

      for (const s of t.symbols) {
        const parsed =
          parseExchangeSymbol(s.symbol, 'spot') ??
          (s.baseAsset && s.quoteAsset
            ? { base: s.baseAsset.toUpperCase(), quote: s.quoteAsset.toUpperCase() }
            : null);
        if (!parsed) continue;
        out.push({
          venue: 'toobit',
          symbol: s.symbol,
          status: s.status || 'TRADING',
          base: parsed.base,
          quote: parsed.quote,
          displayHint: s.baseAssetName || parsed.base,
          assetClass: 'crypto',
        });
      }
      for (const s of b.symbols) {
        const parsed =
          parseExchangeSymbol(s.symbol, 'spot') ??
          (s.baseAsset && s.quoteAsset
            ? { base: s.baseAsset.toUpperCase(), quote: s.quoteAsset.toUpperCase() }
            : null);
        if (!parsed) continue;
        out.push({
          venue: 'bingx',
          symbol: s.symbol,
          status: s.status || 'TRADING',
          base: parsed.base,
          quote: parsed.quote,
          displayHint: s.baseAssetName || parsed.base,
          assetClass: 'crypto',
        });
      }
      for (const s of m.symbols) {
        const parsed =
          parseExchangeSymbol(s.symbol, 'spot') ??
          (s.baseAsset && s.quoteAsset
            ? { base: s.baseAsset.toUpperCase(), quote: s.quoteAsset.toUpperCase() }
            : null);
        if (!parsed) continue;
        out.push({
          venue: 'mexc',
          symbol: s.symbol,
          status: s.status || 'TRADING',
          base: parsed.base,
          quote: parsed.quote,
          displayHint: s.baseAssetName || parsed.base,
          assetClass: 'crypto',
        });
      }
      return out;
    }

    const [t, b, mx] = await Promise.all([
      this.toobit.listFuturesMarkets().catch((e) => {
        this.logger.warn(`Toobit futures list: ${(e as Error).message}`);
        return {
          contracts: [] as Awaited<
            ReturnType<ToobitService['listFuturesMarkets']>
          >['contracts'],
        };
      }),
      this.bingx.listFuturesMarkets().catch((e) => {
        this.logger.warn(`BingX futures list: ${(e as Error).message}`);
        return {
          contracts: [] as Awaited<
            ReturnType<BingxService['listFuturesMarkets']>
          >['contracts'],
        };
      }),
      this.mexc.listFuturesMarkets().catch((e) => {
        this.logger.warn(`MEXC futures list: ${(e as Error).message}`);
        return {
          contracts: [] as Awaited<
            ReturnType<MexcService['listFuturesMarkets']>
          >['contracts'],
        };
      }),
    ]);

    for (const c of t.contracts) {
      const id = normalizeFuturesIdentity({
        symbol: c.symbol,
        underlying: c.underlying,
        quoteAsset: c.quoteAsset,
        categories: c.categories,
      });
      const quote = isFxPairCode(id.base) ? 'USD' : id.quote || c.quoteAsset;
      out.push({
        venue: 'toobit',
        symbol: c.symbol,
        status: c.status || 'TRADING',
        base: id.base,
        quote,
        assetClass: c.assetClass || id.assetClass,
        categories: c.categories,
        contractMultiplier: c.contractMultiplier,
        inverse: c.inverse,
        displayHint: id.displayHint || c.underlying || id.base,
      });
    }
    for (const c of b.contracts) {
      const displayName =
        'displayName' in c && c.displayName != null
          ? String(c.displayName)
          : null;
      const id = normalizeFuturesIdentity({
        symbol: c.symbol,
        underlying: c.underlying,
        quoteAsset: c.quoteAsset,
        displayName,
        categories: c.categories,
      });
      const quote = isFxPairCode(id.base) ? 'USD' : id.quote || c.quoteAsset;
      out.push({
        venue: 'bingx',
        symbol: c.symbol,
        status: c.status || 'TRADING',
        base: id.base,
        quote,
        assetClass: c.assetClass || id.assetClass,
        categories: c.categories,
        contractMultiplier: c.contractMultiplier,
        inverse: c.inverse,
        displayHint: id.displayHint || c.underlying || id.base,
      });
    }
    for (const c of mx.contracts) {
      const displayName =
        'displayName' in c && c.displayName != null
          ? String(c.displayName)
          : null;
      const id = normalizeFuturesIdentity({
        symbol: c.symbol,
        underlying: c.underlying,
        quoteAsset: c.quoteAsset,
        displayName,
        categories: c.categories,
      });
      const quote = isFxPairCode(id.base) ? 'USD' : id.quote || c.quoteAsset;
      out.push({
        venue: 'mexc',
        symbol: c.symbol,
        status: c.status || 'TRADING',
        base: id.base,
        quote,
        assetClass: c.assetClass || id.assetClass,
        categories: c.categories,
        contractMultiplier: c.contractMultiplier,
        inverse: c.inverse,
        displayHint: id.displayHint || c.underlying || id.base,
      });
    }
    return out;
  }

  async listAdmin(kind: MarketKind) {
    let rows = await this.repo.find({
      where: { kind },
      order: { baseAsset: 'ASC', quoteAsset: 'ASC' },
    });
    if (!rows.length) {
      await this.syncKind(kind);
      rows = await this.repo.find({
        where: { kind },
        order: { baseAsset: 'ASC', quoteAsset: 'ASC' },
      });
    }

    const catSet = new Set<string>();
    const assetClasses: Record<string, number> = {};
    const forexTiers: Record<string, number> = {};
    const cryptoSectors: Record<string, number> = {};
    for (const m of rows) {
      (m.categories ?? []).forEach((c) => catSet.add(c));
      assetClasses[m.assetClass] = (assetClasses[m.assetClass] ?? 0) + 1;
      if (m.assetClass === 'forex') {
        const tier = classifyForexTier(m.baseAsset, m.quoteAsset);
        if (tier) forexTiers[tier] = (forexTiers[tier] ?? 0) + 1;
      }
      if (m.assetClass === 'crypto') {
        const sector = classifyCryptoSector(m.categories);
        cryptoSectors[sector] = (cryptoSectors[sector] ?? 0) + 1;
      }
    }

    const summary = {
      matched: rows.filter((r) => r.matchStatus === 'matched').length,
      toobitOnly: rows.filter((r) => r.matchStatus === 'toobit_only').length,
      bingxOnly: rows.filter((r) => r.matchStatus === 'bingx_only').length,
      mexcOnly: rows.filter((r) => r.matchStatus === 'mexc_only').length,
    };

    const prices = await this.loadVenuePrices();
    const coins = await this.coins.getMany(
      rows.map((r) => stripLeveragePrefix(r.baseAsset)),
    );
    const coinFor = (base: string) =>
      coins.get(stripLeveragePrefix(base).toUpperCase()) ??
      coins.get(base.toUpperCase());

    if (kind === 'spot') {
      return {
        count: rows.length,
        serverTime: Date.now(),
        summary,
        symbols: rows.map((m) =>
          this.withPrices(this.toSpotRow(m, coinFor(m.baseAsset)), m, prices),
        ),
      };
    }

    return {
      count: rows.length,
      serverTime: Date.now(),
      categories: [...catSet].sort(),
      assetClasses,
      forexTiers,
      cryptoSectors,
      summary,
      contracts: rows.map((m) =>
        this.withPrices(
          this.toFuturesRow(m, coinFor(m.baseAsset)),
          m,
          prices,
        ),
      ),
    };
  }

  private async loadVenuePrices(): Promise<{
    toobit: Map<string, number>;
    bingx: Map<string, number>;
    mexc: Map<string, number>;
  }> {
    const now = Date.now();
    if (
      this.tickerCache &&
      now - this.tickerCache.at < BrokerMarketService.TICKER_TTL_MS
    ) {
      return {
        toobit: this.tickerCache.toobit,
        bingx: this.tickerCache.bingx,
        mexc: this.tickerCache.mexc,
      };
    }

    const [toobitRows, bingxRows, mexcRows] = await Promise.all([
      this.toobit.getTickers24hBulk().catch((e) => {
        this.logger.warn(`Toobit tickers: ${(e as Error).message}`);
        return [] as Awaited<ReturnType<ToobitService['getTickers24hBulk']>>;
      }),
      this.bingx.getTickers24hBulk().catch((e) => {
        this.logger.warn(`BingX tickers: ${(e as Error).message}`);
        return [] as Awaited<ReturnType<BingxService['getTickers24hBulk']>>;
      }),
      this.mexc.getTickers24hBulk().catch((e) => {
        this.logger.warn(`MEXC tickers: ${(e as Error).message}`);
        return [] as Awaited<ReturnType<MexcService['getTickers24hBulk']>>;
      }),
    ]);

    const toobit = new Map<string, number>();
    for (const t of toobitRows) {
      if (t.symbol && t.last > 0) toobit.set(t.symbol.toUpperCase(), t.last);
    }
    const bingx = new Map<string, number>();
    for (const t of bingxRows) {
      if (t.symbol && t.last > 0) bingx.set(t.symbol.toUpperCase(), t.last);
    }
    const mexc = new Map<string, number>();
    for (const t of mexcRows) {
      if (t.symbol && t.last > 0) mexc.set(t.symbol.toUpperCase(), t.last);
    }

    this.logger.debug(
      `Venue prices loaded: toobit=${toobit.size} bingx=${bingx.size} mexc=${mexc.size}`,
    );

    this.tickerCache = { at: now, toobit, bingx, mexc };
    return { toobit, bingx, mexc };
  }

  private lookupPrice(
    map: Map<string, number>,
    symbol: string | null | undefined,
  ): number | null {
    if (!symbol) return null;
    const key = symbol.toUpperCase();
    const direct = map.get(key);
    if (direct != null) return direct;
    // Fallbacks when exchange id spelling differs slightly
    const alts = [
      key.replace(/-SWAP-/, '-'),
      key.replace(/-SWAP-/, ''),
      key.replace(/-/g, ''),
      key.replace(/_/g, '-'),
      key.replace(/_/g, ''),
    ];
    for (const a of alts) {
      const v = map.get(a);
      if (v != null) return v;
    }
    return null;
  }

  private withPrices<T extends Record<string, unknown>>(
    row: T,
    m: BrokerMarket,
    prices: {
      toobit: Map<string, number>;
      bingx: Map<string, number>;
      mexc: Map<string, number>;
    },
  ): T & {
    toobitPrice: number | null;
    bingxPrice: number | null;
    mexcPrice: number | null;
    priceDiff: number | null;
    priceDiffPct: number | null;
    priceMid: number | null;
  } {
    const toobitPrice = this.lookupPrice(prices.toobit, m.toobitSymbol);
    const bingxPrice = this.lookupPrice(prices.bingx, m.bingxSymbol);
    const mexcPrice = this.lookupPrice(prices.mexc, m.mexcSymbol);

    const pair = [toobitPrice, bingxPrice, mexcPrice].filter(
      (p): p is number => p != null && p > 0,
    );
    let priceDiff: number | null = null;
    let priceDiffPct: number | null = null;
    let priceMid: number | null = null;
    if (pair.length >= 2) {
      const min = Math.min(...pair);
      const max = Math.max(...pair);
      priceDiff = max - min;
      priceMid = pair.reduce((a, b) => a + b, 0) / pair.length;
      priceDiffPct = min > 0 ? (priceDiff / min) * 100 : null;
    }

    return {
      ...row,
      toobitPrice,
      bingxPrice,
      mexcPrice,
      priceDiff,
      priceDiffPct,
      priceMid,
    };
  }

  async getDetail(canonicalKeyRaw: string) {
    const key = decodeURIComponent(canonicalKeyRaw);
    let m = await this.repo.findOne({ where: { canonicalKey: key } });
    if (!m) {
      // allow lookup by base for spot edit pages: BTC → spot:BTC/USDT prefer
      const base = key.toUpperCase().replace(/[^A-Z0-9]/g, '');
      m =
        (await this.repo.findOne({
          where: { kind: 'spot', baseAsset: base, quoteAsset: 'USDT' },
        })) ??
        (await this.repo.findOne({ where: { kind: 'spot', baseAsset: base } }));
    }
    if (!m) throw new NotFoundException(`Market ${key} not found`);
    const coin = await this.coins.getOrCreate(m.baseAsset);
    return {
      ...this.toFuturesRow(m, coin),
      ...this.toSpotRow(m, coin),
      canonicalKey: m.canonicalKey,
      kind: m.kind,
      coin,
      updatedAt: m.updatedAt,
    };
  }

  async updateMarket(
    canonicalKeyRaw: string,
    dto: {
      displayName?: string | null;
      iconUrl?: string | null;
      description?: string | null;
      website?: string | null;
      visible?: boolean;
      adminNote?: string | null;
      preferredVenue?: PreferredVenue;
    },
  ) {
    const key = decodeURIComponent(canonicalKeyRaw);
    const m = await this.repo.findOne({ where: { canonicalKey: key } });
    if (!m) throw new NotFoundException(`Market ${key} not found`);

    const prevVenue = m.preferredVenue;
    const prevExec = m.executionVenue;

    if (dto.displayName !== undefined) {
      m.displayName = dto.displayName?.trim() || null;
    }
    if (dto.iconUrl !== undefined) {
      const v = dto.iconUrl?.trim() || null;
      m.iconUrl = v;
      m.iconCustom = Boolean(v);
    }
    if (dto.description !== undefined) {
      m.description = dto.description?.trim() || null;
    }
    if (dto.website !== undefined) {
      m.website = dto.website?.trim() || null;
    }
    if (dto.visible !== undefined) m.visible = Boolean(dto.visible);
    if (dto.adminNote !== undefined) {
      m.adminNote = dto.adminNote?.trim() || null;
    }
    if (dto.preferredVenue !== undefined) {
      m.preferredVenue = dto.preferredVenue;
      m.executionVenue = resolveExecutionVenue({
        preferred: m.preferredVenue,
        hasToobit: Boolean(m.toobitSymbol),
        hasBingx: Boolean(m.bingxSymbol),
        hasMexc: Boolean(m.mexcSymbol),
        defaultVenue: this.defaultVenue,
      });
    }
    const saved = await this.repo.save(m);

    let quoteReload: QuoteReloadResult | null = null;
    const venueChanged =
      dto.preferredVenue !== undefined &&
      (dto.preferredVenue !== prevVenue ||
        saved.executionVenue !== prevExec);
    if (venueChanged && saved.kind === 'futures') {
      quoteReload = await this.reloadQuotesForMarket(saved);
      // Rebind any live desk subscriptions to the new venue
      void this.liveGateway
        ?.reloadLiveRoute(saved.bingxSymbol || saved.toobitSymbol || saved.canonicalKey)
        .catch((e) =>
          this.logger.debug(
            `live route reload: ${(e as Error).message}`,
          ),
        );
    }

    const coin = await this.coins.getOrCreate(saved.baseAsset);
    const row =
      saved.kind === 'spot'
        ? this.toSpotRow(saved, coin)
        : this.toFuturesRow(saved, coin);

    return {
      ...row,
      quoteReload,
    };
  }

  isQuoteReloadBusy(canonicalKeyRaw: string): boolean {
    const key = decodeURIComponent(canonicalKeyRaw);
    const at = this.quoteReloadBusy.get(key);
    if (!at) return false;
    if (Date.now() - at > 120_000) {
      this.quoteReloadBusy.delete(key);
      return false;
    }
    return true;
  }

  /**
   * Resolve live quote routing from admin preferredVenue.
   * Matches any venue symbol / normalized form.
   */
  async resolveQuoteRoute(rawSymbol: string): Promise<{
    venue: ExchangeVenue;
    exchangeSymbol: string;
    cacheSymbols: string[];
    canonicalKey: string;
    preferredVenue: PreferredVenue;
  } | null> {
    const m = await this.findFuturesByAnySymbol(rawSymbol);
    if (!m?.executionVenue) return null;
    const exchangeSymbol = this.exchangeSymbolFor(m, m.executionVenue);
    if (!exchangeSymbol) return null;
    return {
      venue: m.executionVenue,
      exchangeSymbol,
      cacheSymbols: this.cacheSymbolsFor(m),
      canonicalKey: m.canonicalKey,
      preferredVenue: m.preferredVenue,
    };
  }

  async findFuturesByAnySymbol(raw: string): Promise<BrokerMarket | null> {
    const candidates = new Set<string>();
    const trimmed = String(raw ?? '').trim().toUpperCase();
    if (!trimmed) return null;
    candidates.add(trimmed);
    candidates.add(normalizeFuturesSymbol(trimmed));
    candidates.add(trimmed.replace(/-/g, '_'));
    candidates.add(trimmed.replace(/_/g, '-'));
    // Mistaken SWAP on BingX TradFi
    if (/-SWAP-/.test(trimmed)) {
      candidates.add(trimmed.replace(/-SWAP-(USDT|USDC|USD)$/i, '-$1'));
    }
    const list = [...candidates];
    const hit = await this.repo.findOne({
      where: [
        { kind: 'futures' as MarketKind, toobitSymbol: In(list) },
        { kind: 'futures' as MarketKind, bingxSymbol: In(list) },
        { kind: 'futures' as MarketKind, mexcSymbol: In(list) },
      ],
    });
    return hit;
  }

  async reloadQuotesByCanonicalKey(
    canonicalKeyRaw: string,
  ): Promise<QuoteReloadResult> {
    const key = decodeURIComponent(canonicalKeyRaw);
    const m = await this.repo.findOne({ where: { canonicalKey: key } });
    if (!m) throw new NotFoundException(`Market ${key} not found`);
    return this.reloadQuotesForMarket(m);
  }

  /**
   * Wipe 1h candle + ticker cache for this market's alias symbols, then
   * refill from the current execution venue (Toobit / BingX / MEXC).
   */
  async reloadQuotesForMarket(m: BrokerMarket): Promise<QuoteReloadResult> {
    if (m.kind !== 'futures') {
      return {
        status: 'skipped',
        venue: null,
        exchangeSymbol: null,
        cacheSymbols: [],
        bars1h: 0,
        last: null,
        volumeQuote: null,
        error: 'not_futures',
      };
    }

    const venue = m.executionVenue;
    const exchangeSymbol = venue ? this.exchangeSymbolFor(m, venue) : null;
    const cacheSymbols = this.cacheSymbolsFor(m);

    if (!venue || !exchangeSymbol || cacheSymbols.length === 0) {
      return {
        status: 'skipped',
        venue,
        exchangeSymbol,
        cacheSymbols,
        bars1h: 0,
        last: null,
        volumeQuote: null,
        error: 'no_venue_symbol',
      };
    }

    if (this.quoteReloadBusy.has(m.canonicalKey)) {
      return {
        status: 'skipped',
        venue,
        exchangeSymbol,
        cacheSymbols,
        bars1h: 0,
        last: null,
        volumeQuote: null,
        error: 'busy',
      };
    }

    this.quoteReloadBusy.set(m.canonicalKey, Date.now());
    try {
      // Clear previous venue cache for all aliases
      await this.candleRepo.delete({
        symbol: In(cacheSymbols),
        interval: '1h',
      });
      await this.tickerRepo.delete({ symbol: In(cacheSymbols) });

      const { bars, ticker } = await this.fetchVenueQuoteData(
        venue,
        exchangeSymbol,
      );

      for (const cacheSym of cacheSymbols) {
        for (const b of bars) {
          const timeSec = Math.floor(b.time > 1e12 ? b.time / 1000 : b.time);
          await this.candleRepo.save({
            symbol: cacheSym,
            interval: '1h',
            time: timeSec as any,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
            volume: b.volume,
          });
        }

        const sparkline = bars.map((b) => b.close).slice(-24);
        const last =
          ticker?.last && ticker.last > 0
            ? ticker.last
            : bars.length
              ? bars[bars.length - 1].close
              : 0;
        if (!(last > 0)) continue;
        const row = new ToobitFuturesTicker();
        row.symbol = cacheSym;
        row.last = last;
        row.change24hPct = ticker?.change24hPct ?? 0;
        row.high24h = ticker?.high ?? 0;
        row.low24h = ticker?.low ?? 0;
        row.volumeQuote = ticker?.volumeQuote ?? 0;
        row.sparkline = sparkline.length ? sparkline : null;
        await this.tickerRepo.save(row);
      }

      this.logger.log(
        `Quote cache reloaded ${m.canonicalKey} ← ${venue}:${exchangeSymbol} (${bars.length}×1h)`,
      );

      return {
        status: 'ok',
        venue,
        exchangeSymbol,
        cacheSymbols,
        bars1h: bars.length,
        last: ticker?.last ?? (bars.at(-1)?.close ?? null),
        volumeQuote: ticker?.volumeQuote ?? null,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      this.logger.warn(
        `Quote reload failed ${m.canonicalKey} (${venue}:${exchangeSymbol}): ${msg}`,
      );
      return {
        status: 'error',
        venue,
        exchangeSymbol,
        cacheSymbols,
        bars1h: 0,
        last: null,
        volumeQuote: null,
        error: msg,
      };
    } finally {
      this.quoteReloadBusy.delete(m.canonicalKey);
    }
  }

  private exchangeSymbolFor(
    m: BrokerMarket,
    venue: ExchangeVenue,
  ): string | null {
    const s =
      venue === 'toobit'
        ? m.toobitSymbol
        : venue === 'bingx'
          ? m.bingxSymbol
          : m.mexcSymbol;
    return s ? s.toUpperCase() : null;
  }

  private cacheSymbolsFor(m: BrokerMarket): string[] {
    const out = new Set<string>();
    for (const s of [m.bingxSymbol, m.toobitSymbol, m.mexcSymbol]) {
      if (s?.trim()) out.add(s.trim().toUpperCase());
    }
    return [...out];
  }

  private async fetchVenueQuoteData(
    venue: ExchangeVenue,
    exchangeSymbol: string,
  ): Promise<{
    bars: Array<{
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>;
    ticker: {
      last: number;
      change24hPct: number;
      high: number;
      low: number;
      volumeQuote: number;
    } | null;
  }> {
    if (venue === 'bingx') {
      const [bars, t] = await Promise.all([
        this.bingx.getKlines({
          symbol: exchangeSymbol,
          interval: '1h',
          limit: 168,
        }),
        this.bingx.getSwapTicker(exchangeSymbol).catch(() => null),
      ]);
      return {
        bars,
        ticker: t
          ? {
              last: t.last,
              change24hPct: t.change24hPct,
              high: t.high,
              low: t.low,
              volumeQuote: t.volumeQuote,
            }
          : null,
      };
    }
    if (venue === 'toobit') {
      const [bars, t] = await Promise.all([
        this.toobit.getKlines({
          symbol: exchangeSymbol,
          interval: '1h',
          limit: 168,
        }),
        this.toobit.getFuturesTicker(exchangeSymbol).catch(() => null),
      ]);
      return {
        bars,
        ticker: t
          ? {
              last: t.last,
              change24hPct: t.change24hPct,
              high: t.high,
              low: t.low,
              volumeQuote: t.volumeQuote,
            }
          : null,
      };
    }
    // mexc
    const [bars, t] = await Promise.all([
      this.mexc.getKlines({
        symbol: exchangeSymbol,
        interval: '1h',
        limit: 168,
      }),
      this.mexc.getContractTicker(exchangeSymbol).catch(() => null),
    ]);
    return {
      bars,
      ticker: t
        ? {
            last: t.last,
            change24hPct: t.change24hPct,
            high: t.high,
            low: t.low,
            volumeQuote: t.volumeQuote,
          }
        : null,
    };
  }

  /** Public spot list (visible only) — asset-centric for UI. */
  async listPublicSpot() {
    const rows = await this.repo.find({
      where: { kind: 'spot', visible: true },
      order: { baseAsset: 'ASC' },
    });
    const byBase = new Map<string, BrokerMarket>();
    for (const m of rows) {
      if (m.status !== 'TRADING' && m.status !== '') continue;
      const prev = byBase.get(m.baseAsset);
      if (!prev) {
        byBase.set(m.baseAsset, m);
        continue;
      }
      if (prev.quoteAsset !== 'USDT' && m.quoteAsset === 'USDT') {
        byBase.set(m.baseAsset, m);
      }
    }
    const symbols = [...byBase.values()].map((m) => this.toSpotRow(m));
    return { count: symbols.length, serverTime: Date.now(), symbols };
  }

  async listPublicFutures(opts?: {
    status?: string;
    assetClass?: string;
    q?: string;
    limit?: number;
  }) {
    let rows = await this.repo.find({
      where: { kind: 'futures', visible: true },
      order: { baseAsset: 'ASC' },
    });
    if (opts?.status && opts.status !== 'ALL') {
      rows = rows.filter((r) => r.status === opts.status);
    }
    if (opts?.assetClass && opts.assetClass !== 'ALL') {
      rows = rows.filter((r) => r.assetClass === opts.assetClass);
    }
    if (opts?.q) {
      const n = opts.q.toUpperCase();
      rows = rows.filter(
        (r) =>
          r.baseAsset.includes(n) ||
          r.canonicalKey.toUpperCase().includes(n) ||
          (r.displayName ?? '').toUpperCase().includes(n),
      );
    }
    const limit = Math.min(500, Math.max(1, opts?.limit ?? 200));
    return {
      count: rows.length,
      contracts: rows.slice(0, limit).map((m) => this.toFuturesRow(m)),
    };
  }

  /** Venue the broker should use to open a user position. */
  async resolveVenueForCanonical(
    canonicalKeyRaw: string,
  ): Promise<{ venue: ExchangeVenue; exchangeSymbol: string } | null> {
    const m = await this.repo.findOne({
      where: { canonicalKey: decodeURIComponent(canonicalKeyRaw) },
    });
    if (!m?.executionVenue) return null;
    const exchangeSymbol =
      m.executionVenue === 'toobit'
        ? m.toobitSymbol
        : m.executionVenue === 'bingx'
          ? m.bingxSymbol
          : m.mexcSymbol;
    if (!exchangeSymbol) return null;
    return { venue: m.executionVenue, exchangeSymbol };
  }

  private normalizedFields(m: BrokerMarket, coin?: CoinInfo | null) {
    const normalizedSymbol = `${m.baseAsset}/${m.quoteAsset}`;
    const nice =
      coin?.name?.trim() ||
      m.displayName?.trim() ||
      m.baseAsset;
    const normalizedName =
      nice.toUpperCase() === m.baseAsset.toUpperCase()
        ? normalizedSymbol
        : `${nice} (${normalizedSymbol})`;
    return { normalizedSymbol, normalizedName };
  }

  private toSpotRow(m: BrokerMarket, coin?: CoinInfo | null) {
    const norm = this.normalizedFields(m, coin);
    return {
      symbol: m.bingxSymbol || m.toobitSymbol || m.mexcSymbol || `${m.baseAsset}${m.quoteAsset}`,
      status: m.status,
      baseAsset: m.baseAsset,
      quoteAsset: m.quoteAsset,
      baseAssetName: coin?.name || m.displayName || m.baseAsset,
      quoteAssetName: m.quoteAsset,
      allowMargin: false,
      displayName: m.displayName || coin?.name || m.baseAsset,
      ...norm,
      iconUrl: m.iconUrl || coin?.iconUrl || null,
      hasCustomIcon: m.iconCustom,
      hasCustomName: Boolean(m.displayName),
      visible: m.visible,
      description: m.description ?? coin?.description ?? null,
      website: m.website ?? coin?.website ?? null,
      canonicalKey: m.canonicalKey,
      matchStatus: m.matchStatus,
      toobitSymbol: m.toobitSymbol,
      toobitStatus: m.toobitStatus,
      bingxSymbol: m.bingxSymbol,
      bingxStatus: m.bingxStatus,
      mexcSymbol: m.mexcSymbol,
      mexcStatus: m.mexcStatus,
      preferredVenue: m.preferredVenue,
      executionVenue: m.executionVenue,
    };
  }

  private toFuturesRow(m: BrokerMarket, coin?: CoinInfo | null) {
    const norm = this.normalizedFields(m, coin);
    const forexTier: ForexTier | null =
      m.assetClass === 'forex'
        ? classifyForexTier(m.baseAsset, m.quoteAsset)
        : null;
    const cryptoSector: CryptoSectorId | null =
      m.assetClass === 'crypto' ? classifyCryptoSector(m.categories) : null;
    return {
      symbol:
        m.toobitSymbol ||
        m.bingxSymbol ||
        m.mexcSymbol ||
        `${m.baseAsset}-USDT`,
      status: m.status,
      underlying: m.baseAsset,
      quoteAsset: m.quoteAsset,
      marginToken: m.quoteAsset,
      inverse: m.inverse,
      index: m.canonicalKey,
      contractMultiplier: m.contractMultiplier,
      categories: m.categories ?? [],
      isRwa: m.assetClass === 'stock',
      rwaType: m.assetClass === 'stock' ? 'STOCK' : null,
      assetClass: m.assetClass,
      forexTier,
      cryptoSector,
      closingStartTime: null,
      closingEndTime: null,
      iconUrl: m.iconUrl || coin?.iconUrl || null,
      displayName: m.displayName || coin?.name || m.baseAsset,
      ...norm,
      description: m.description ?? coin?.description ?? null,
      website: m.website ?? coin?.website ?? null,
      visible: m.visible,
      iconCustom: m.iconCustom,
      hasCustomName: Boolean(m.displayName),
      hasCustomIcon: m.iconCustom,
      adminNote: m.adminNote,
      canonicalKey: m.canonicalKey,
      matchStatus: m.matchStatus,
      toobitSymbol: m.toobitSymbol,
      toobitStatus: m.toobitStatus,
      bingxSymbol: m.bingxSymbol,
      bingxStatus: m.bingxStatus,
      mexcSymbol: m.mexcSymbol,
      mexcStatus: m.mexcStatus,
      preferredVenue: m.preferredVenue,
      executionVenue: m.executionVenue,
    };
  }

  /** Prefer TradFi classification when any venue provides it. */
  private pickAssetClass(
    a?: string,
    b?: string,
    c?: string,
    base?: string,
    quote?: string,
  ): string {
    const inferred = this.inferAssetClass(base ?? '', quote ?? '');
    const rank = (x?: string) => {
      switch (x) {
        case 'metal':
        case 'forex':
          return 5;
        case 'index':
        case 'commodity':
        case 'stock':
          return 4;
        case 'crypto':
          return 1;
        default:
          return 0;
      }
    };
    const candidates = [a, b, c, inferred].filter(Boolean) as string[];
    candidates.sort((x, y) => rank(y) - rank(x));
    return candidates[0] ?? 'crypto';
  }

  private inferAssetClass(base: string, quote: string): string {
    const u = stripLeveragePrefix(base).toUpperCase();
    return classifyTradFiCode(u) ?? 'crypto';
  }
}
