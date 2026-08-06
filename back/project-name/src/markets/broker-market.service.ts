import { Injectable, Logger, NotFoundException, Optional, Inject, forwardRef, BadGatewayException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { mkdir, writeFile } from 'fs/promises';
import { extname, join } from 'path';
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
import {
  downloadIconToUploads,
  fetchCoinGeckoIcon,
  probeIconUrl,
  tradfiIconFallback,
  writeMonogramSvg,
} from '../toobit/icon-enrich';
import {
  applyTaxonomyToEntity,
  classifyMarketTaxonomy,
  mergeCategoryTags,
} from './market-taxonomy';
import { ToobitFuturesMarket } from '../toobit/toobit-futures-market.entity';

function iconDelay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function isUsableIconUrl(url: string | null | undefined): boolean {
  const u = String(url || '').trim();
  return /^https?:\/\//i.test(u) || u.startsWith('/uploads/');
}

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
    @InjectRepository(ToobitFuturesMarket)
    private readonly catalogRepo: Repository<ToobitFuturesMarket>,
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

  /**
   * Seed map for catalog sync: base|quote → thematic categories from broker.
   */
  async getFuturesCategorySeedMap(): Promise<
    Map<string, { categories: string[]; assetClass: string }>
  > {
    const rows = await this.repo.find({
      where: { kind: 'futures' },
      select: {
        baseAsset: true,
        quoteAsset: true,
        categories: true,
        assetClass: true,
      },
    });
    const map = new Map<string, { categories: string[]; assetClass: string }>();
    for (const r of rows) {
      const base = String(r.baseAsset || '').toUpperCase();
      const quote = String(r.quoteAsset || 'USDT').toUpperCase();
      const cats = Array.isArray(r.categories) ? r.categories : [];
      const payload = { categories: cats, assetClass: r.assetClass };
      map.set(`${base}|${quote}`, payload);
      if (!map.has(`${base}|USDT`)) map.set(`${base}|USDT`, payload);
      if (!map.has(base)) map.set(base, payload);
    }
    return map;
  }

  /**
   * Rebuild structured taxonomy on broker_markets + toobit_futures_markets.
   */
  async rebuildTaxonomy(opts?: { forceLocked?: boolean }): Promise<{
    brokerUpdated: number;
    catalogUpdated: number;
    assetClasses: Record<string, number>;
    quoteMarkets: Record<string, number>;
    cryptoSectors: Record<string, number>;
    forexTiers: Record<string, number>;
    metalKinds: Record<string, number>;
    commodityKinds: Record<string, number>;
  }> {
    const force = Boolean(opts?.forceLocked);
    const brokers = await this.repo.find({ where: { kind: 'futures' } });
    let brokerUpdated = 0;
    for (const m of brokers) {
      if (m.taxonomyLocked && !force) continue;
      applyTaxonomyToEntity(
        m,
        classifyMarketTaxonomy({
          symbol:
            m.toobitSymbol ||
            m.bingxSymbol ||
            m.mexcSymbol ||
            `${m.baseAsset}-USDT`,
          baseAsset: m.baseAsset,
          quoteAsset: m.quoteAsset,
          assetClass: m.assetClass,
          categories: m.categories,
          displayName: m.displayName,
          taxonomySource: 'merged',
        }),
        { force },
      );
      brokerUpdated++;
    }
    if (brokers.length) {
      await this.repo.save(brokers, { chunk: 100 });
    }

    const seed = await this.getFuturesCategorySeedMap();
    const catalog = await this.catalogRepo.find();
    let catalogUpdated = 0;
    for (const m of catalog) {
      if (m.taxonomyLocked && !force) continue;
      const base = String(m.underlying || '').toUpperCase();
      const quote = String(m.quoteAsset || 'USDT').toUpperCase();
      const fromBroker =
        seed.get(`${base}|${quote}`) ||
        seed.get(`${base}|USDT`) ||
        seed.get(base);
      const cats = mergeCategoryTags(m.categories, fromBroker?.categories);
      applyTaxonomyToEntity(
        m,
        classifyMarketTaxonomy({
          symbol: m.symbol,
          baseAsset: m.underlying,
          quoteAsset: m.quoteAsset,
          assetClass: fromBroker?.assetClass || m.assetClass,
          categories: cats,
          displayName: m.displayName,
          taxonomySource: 'merged',
        }),
        { force },
      );
      catalogUpdated++;
    }
    if (catalog.length) {
      await this.catalogRepo.save(catalog, { chunk: 100 });
    }

    const assetClasses: Record<string, number> = {};
    const quoteMarkets: Record<string, number> = {};
    const cryptoSectors: Record<string, number> = {};
    const forexTiers: Record<string, number> = {};
    const metalKinds: Record<string, number> = {};
    const commodityKinds: Record<string, number> = {};
    for (const m of brokers) {
      assetClasses[m.assetClass] = (assetClasses[m.assetClass] ?? 0) + 1;
      const qm = m.quoteMarket || 'USDT';
      quoteMarkets[qm] = (quoteMarkets[qm] ?? 0) + 1;
      if (m.cryptoSector) {
        cryptoSectors[m.cryptoSector] =
          (cryptoSectors[m.cryptoSector] ?? 0) + 1;
      }
      if (m.forexTier) {
        forexTiers[m.forexTier] = (forexTiers[m.forexTier] ?? 0) + 1;
      }
      if (m.metalKind) {
        metalKinds[m.metalKind] = (metalKinds[m.metalKind] ?? 0) + 1;
      }
      if (m.commodityKind) {
        commodityKinds[m.commodityKind] =
          (commodityKinds[m.commodityKind] ?? 0) + 1;
      }
    }

    this.logger.log(
      `Taxonomy rebuild: broker=${brokerUpdated} catalog=${catalogUpdated}`,
    );
    return {
      brokerUpdated,
      catalogUpdated,
      assetClasses,
      quoteMarkets,
      cryptoSectors,
      forexTiers,
      metalKinds,
      commodityKinds,
    };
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
      const categories = mergeCategoryTags(
        g.toobit?.categories,
        g.bingx?.categories,
        g.mexc?.categories,
        prev?.categories,
      );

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
      entity.taxonomyLocked = prev?.taxonomyLocked ?? false;
      if (!entity.taxonomyLocked) {
        applyTaxonomyToEntity(
          entity,
          classifyMarketTaxonomy({
            symbol:
              g.toobit?.symbol ||
              g.bingx?.symbol ||
              g.mexc?.symbol ||
              `${g.base}-USDT`,
            baseAsset: g.base,
            quoteAsset: g.quote,
            assetClass,
            categories: entity.categories,
            displayName: prev?.displayName ?? sample.displayHint,
            taxonomySource: 'merged',
          }),
        );
      } else {
        entity.quoteMarket = prev?.quoteMarket ?? 'USDT';
        entity.cryptoSector = prev?.cryptoSector ?? null;
        entity.forexTier = prev?.forexTier ?? null;
        entity.metalKind = prev?.metalKind ?? null;
        entity.commodityKind = prev?.commodityKind ?? null;
        entity.taxonomySource = prev?.taxonomySource ?? 'manual';
        entity.categories = prev?.categories ?? entity.categories;
        entity.assetClass = prev?.assetClass ?? assetClass;
      }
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
      entity.descriptionFa =
        prev?.descriptionFa ??
        coin?.descriptionFa ??
        (coin?.description && /[\u0600-\u06FF]/.test(coin.description)
          ? coin.description
          : null) ??
        null;
      entity.descriptionEn =
        prev?.descriptionEn ??
        coin?.descriptionEn ??
        (coin?.description && !/[\u0600-\u06FF]/.test(coin.description)
          ? coin.description
          : null) ??
        null;
      entity.shortTagline = prev?.shortTagline ?? coin?.shortTagline ?? null;
      entity.website = prev?.website ?? coin?.website ?? null;
      entity.whitepaperUrl =
        prev?.whitepaperUrl ?? coin?.whitepaperUrl ?? null;
      entity.twitterUrl = prev?.twitterUrl ?? coin?.twitterUrl ?? null;
      entity.telegramUrl = prev?.telegramUrl ?? coin?.telegramUrl ?? null;
      entity.explorerUrl = prev?.explorerUrl ?? coin?.explorerUrl ?? null;
      entity.visible = prev?.visible ?? true;
      entity.adminNote = prev?.adminNote ?? null;
      entity.aiEnrichedAt = prev?.aiEnrichedAt ?? null;
      // Prefer custom / coin icons. Never invent unprobed SpotHQ CDN URLs —
      // those 404 often and make the admin list look like logos "don't work".
      entity.iconUrl =
        prev?.iconCustom && prev.iconUrl
          ? prev.iconUrl
          : coin?.iconUrl ?? prev?.iconUrl ?? null;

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
    const quoteMarkets: Record<string, number> = {};
    for (const m of rows) {
      (m.categories ?? []).forEach((c) => catSet.add(c));
      assetClasses[m.assetClass] = (assetClasses[m.assetClass] ?? 0) + 1;
      const qm = m.quoteMarket || 'USDT';
      quoteMarkets[qm] = (quoteMarkets[qm] ?? 0) + 1;
      if (m.assetClass === 'forex') {
        const tier =
          (m.forexTier as ForexTier | null) ||
          classifyForexTier(m.baseAsset, m.quoteAsset);
        if (tier) forexTiers[tier] = (forexTiers[tier] ?? 0) + 1;
      }
      if (m.assetClass === 'crypto') {
        const sector =
          (m.cryptoSector as CryptoSectorId | null) ||
          classifyCryptoSector(m.categories);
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
      quoteMarkets,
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
    this.ensureTradingRuleDefaults(m);
    const coin = await this.coins.getOrCreate(m.baseAsset);
    return {
      ...this.toFuturesRow(m, coin),
      ...this.toSpotRow(m, coin),
      canonicalKey: m.canonicalKey,
      kind: m.kind,
      coin,
      updatedAt: m.updatedAt,
      tradingRules: this.tradingRulesView(m),
    };
  }

  async syncCoinFundamentals(canonicalKeyRaw: string) {
    const key = decodeURIComponent(canonicalKeyRaw);
    const m = await this.repo.findOne({ where: { canonicalKey: key } });
    if (!m) throw new NotFoundException(`Market ${key} not found`);
    await this.coins.syncFundamentals(m.baseAsset);
    return this.getDetail(key);
  }

  private ensureTradingRuleDefaults(m: BrokerMarket) {
    if (m.fundingIntervalHours == null) m.fundingIntervalHours = 8;
    if (m.maxLeverage == null) m.maxLeverage = 125;
    if (m.minTradeValue == null) m.minTradeValue = 2;
    if (
      m.minTradeQty == null &&
      m.contractMultiplier > 0 &&
      m.contractMultiplier < 1
    ) {
      m.minTradeQty = m.contractMultiplier;
    }
    if (m.priceTickSize == null) {
      // crypto majors vs alts heuristic
      const base = m.baseAsset.toUpperCase();
      m.priceTickSize =
        base === 'BTC' || base === 'XBT' ? 0.1 : base === 'ETH' ? 0.01 : 0.0001;
    }
    if (m.pricePrecision == null && m.priceTickSize != null) {
      const s = String(m.priceTickSize);
      const dot = s.indexOf('.');
      m.pricePrecision = dot >= 0 ? s.length - dot - 1 : 0;
    }
    if (m.qtyPrecision == null) {
      m.qtyPrecision = m.minTradeQty != null && m.minTradeQty < 1 ? 4 : 3;
    }
    if (!m.indexPriceSources?.trim()) {
      m.indexPriceSources = 'BINANCE, OKX, BYBIT';
    }
  }

  private tradingRulesView(m: BrokerMarket) {
    return {
      contract: `${m.baseAsset}${m.quoteAsset}`,
      contractType: 'Perpetual Futures',
      settlementCurrency: m.quoteAsset,
      sourceOfIndexPrice: m.indexPriceSources || 'BINANCE, OKX, BYBIT',
      pricePrecision: m.pricePrecision,
      minTickSize: m.priceTickSize,
      minTradeAmount: m.minTradeQty,
      minTradeValue: m.minTradeValue,
      qtyPrecision: m.qtyPrecision,
      fundingIntervalHours: m.fundingIntervalHours ?? 8,
      maxLeverage: m.maxLeverage ?? 125,
      contractMultiplier: m.contractMultiplier,
      inverse: m.inverse,
      unrealizedPnlFormula: {
        long: 'Position size × (mark price − entry price)',
        short: 'Position size × (entry price − mark price)',
      },
      closedPnlFormula: {
        long: 'Position size × (avg close − entry price)',
        short: 'Position size × (entry price − avg close)',
      },
    };
  }

  /**
   * Dual-write icon for admin futures list (broker_markets + coin_info).
   * Skips rows that already have iconCustom=true with a usable URL.
   */
  async applyFuturesIconEnrichment(opts: {
    baseAsset: string;
    toobitSymbol?: string | null;
    iconUrl: string;
    displayName?: string;
    force?: boolean;
  }): Promise<{ brokerUpdated: number }> {
    const base = String(opts.baseAsset || '')
      .trim()
      .toUpperCase();
    const iconUrl = String(opts.iconUrl || '').trim();
    if (!base || !isUsableIconUrl(iconUrl)) {
      return { brokerUpdated: 0 };
    }

    await this.coins.upsertManual(base, {
      iconUrl,
      name: opts.displayName?.trim() || undefined,
    });

    const rows = await this.repo.find({
      where: { kind: 'futures', baseAsset: base },
    });
    const dirty: BrokerMarket[] = [];
    for (const m of rows) {
      if (!opts.force && m.iconCustom && isUsableIconUrl(m.iconUrl)) continue;
      m.iconUrl = iconUrl;
      m.iconCustom = true;
      if (opts.displayName?.trim() && !m.displayName?.trim()) {
        m.displayName = opts.displayName.trim();
      }
      dirty.push(m);
    }
    if (dirty.length) await this.repo.save(dirty);
    return { brokerUpdated: dirty.length };
  }

  /**
   * Upload logo for a BrokerMarket row (canonicalKey from admin edit URL).
   * This is the source of truth for the admin futures list.
   */
  async saveMarketIcon(
    canonicalKeyRaw: string,
    file: { buffer: Buffer; originalname: string; mimetype?: string },
  ) {
    const key = decodeURIComponent(canonicalKeyRaw);
    const m = await this.repo.findOne({ where: { canonicalKey: key } });
    if (!m) throw new NotFoundException(`Market ${key} not found`);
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
    const safeName = m.canonicalKey
      .replace(/[^A-Z0-9_-]/gi, '_')
      .toLowerCase()
      .slice(0, 80);
    const filename = `${safeName}-${Date.now()}${safeExt}`;
    await writeFile(join(dir, filename), file.buffer);

    const iconUrl = `/uploads/futures-icons/${filename}`;
    m.iconUrl = iconUrl;
    m.iconCustom = true;
    await this.repo.save(m);

    await this.coins.upsertManual(m.baseAsset, { iconUrl }).catch(() => null);

    this.logger.log(`Market icon uploaded for ${m.canonicalKey}: ${iconUrl}`);
    return {
      canonicalKey: m.canonicalKey,
      iconUrl,
      iconCustom: true,
      market: this.toFuturesRow(m),
    };
  }

  /**
   * Fill missing / broken futures icons on BrokerMarket (admin list source).
   * CoinGecko → TradFi → existing coin_info → AI (optional).
   */
  async enrichFuturesIcons(opts?: {
    limit?: number;
    useAi?: boolean;
  }): Promise<{
    scanned: number;
    updated: number;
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

    const candidates = await this.repo
      .createQueryBuilder('m')
      .where('m.kind = :kind', { kind: 'futures' })
      .andWhere(
        `(m.iconCustom = false
          OR m.iconUrl IS NULL
          OR m.iconUrl = :empty
          OR m.iconUrl LIKE :spothq)`,
        {
          empty: '',
          spothq: '%cryptocurrency-icons%',
        },
      )
      .orderBy('m.baseAsset', 'ASC')
      .take(800)
      .getMany();

    // Reset soft-broken SpotHQ guesses so they can be replaced.
    for (const m of candidates) {
      if (
        m.iconCustom &&
        m.iconUrl &&
        m.iconUrl.includes('cryptocurrency-icons')
      ) {
        m.iconCustom = false;
      }
    }

    let updated = 0;
    let aiUsed = 0;
    let skipped = 0;
    let failed = 0;
    const samples: Array<{ symbol: string; iconUrl: string; source: string }> =
      [];
    const needAi: BrokerMarket[] = [];

    const persist = async (
      m: BrokerMarket,
      iconUrl: string,
      source: string,
      name?: string,
    ) => {
      if (!isUsableIconUrl(iconUrl)) return;
      const safeName = m.canonicalKey
        .replace(/[^A-Z0-9_-]/gi, '_')
        .toLowerCase()
        .slice(0, 80);
      // Always mirror remote logos onto this server (stable /uploads/ paths).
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
      await this.repo.save(m);
      await this.coins
        .upsertManual(m.baseAsset, {
          iconUrl: localUrl,
          name: name || undefined,
        })
        .catch(() => null);
      updated++;
      if (samples.length < 12) {
        samples.push({
          symbol: m.canonicalKey,
          iconUrl: localUrl,
          source,
        });
      }
    };

    for (const m of candidates) {
      if (updated >= limit) break;

      // Already mirrored locally — keep.
      if (m.iconUrl?.startsWith('/uploads/')) {
        m.iconCustom = true;
        await this.repo.save(m);
        skipped++;
        continue;
      }

      // Working remote URL → download to disk.
      if (isUsableIconUrl(m.iconUrl) && m.iconUrl!.startsWith('http')) {
        if (await probeIconUrl(m.iconUrl!)) {
          await persist(m, m.iconUrl!, 'mirror');
          if (m.iconCustom && m.iconUrl?.startsWith('/uploads/')) continue;
        }
        // Broken CDN / dead link — clear and re-resolve.
        m.iconUrl = null;
      }

      if (m.assetClass === 'crypto' || m.assetClass === 'other') {
        const cg = await fetchCoinGeckoIcon(m.baseAsset);
        if (cg?.iconUrl) {
          await persist(m, cg.iconUrl, 'coingecko', cg.name);
          await iconDelay(280);
          if (m.iconCustom && m.iconUrl?.startsWith('/uploads/')) continue;
        }
      }

      const tradfi = tradfiIconFallback(m.baseAsset, m.assetClass || '');
      if (tradfi) {
        await persist(m, tradfi, 'tradfi');
        if (m.iconCustom && m.iconUrl?.startsWith('/uploads/')) continue;
      }

      try {
        const coin = await this.coins.getOrCreate(m.baseAsset);
        if (isUsableIconUrl(coin.iconUrl) && (await probeIconUrl(coin.iconUrl!))) {
          await persist(m, coin.iconUrl!, 'coin_info', coin.name || undefined);
          if (m.iconCustom && m.iconUrl?.startsWith('/uploads/')) continue;
        }
      } catch {
        /* ignore */
      }

      needAi.push(m);
    }

    if (useAi && needAi.length && updated < limit) {
      for (const m of needAi) {
        if (updated >= limit) break;
        try {
          aiUsed++;
          const coin = await this.coins.aiComplete(m.baseAsset);
          if (isUsableIconUrl(coin.iconUrl)) {
            await persist(
              m,
              coin.iconUrl!,
              'ai',
              coin.name || undefined,
            );
          }
          await iconDelay(350);
        } catch (err) {
          this.logger.warn(
            `AI icon ${m.baseAsset}: ${(err as Error).message}`,
          );
        }
      }
    }

    // Last resort: local monogram SVG (no AI brand invention).
    for (const m of needAi) {
      if (updated >= limit) break;
      if (m.iconUrl?.startsWith('/uploads/')) continue;
      try {
        const safeName = m.canonicalKey
          .replace(/[^A-Z0-9_-]/gi, '_')
          .toLowerCase()
          .slice(0, 80);
        const local = await writeMonogramSvg(
          m.displayName || m.baseAsset,
          safeName,
        );
        m.iconUrl = local;
        m.iconCustom = true;
        await this.repo.save(m);
        await this.coins
          .upsertManual(m.baseAsset, { iconUrl: local })
          .catch(() => null);
        updated++;
        if (samples.length < 12) {
          samples.push({
            symbol: m.canonicalKey,
            iconUrl: local,
            source: 'monogram',
          });
        }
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
      updated,
      aiUsed,
      skipped,
      failed,
      remaining,
      model: null,
      samples,
      note:
        'Logos mirrored to /uploads/futures-icons on this server. Re-run Enrich for remaining.',
    };
  }

  async updateMarket(
    canonicalKeyRaw: string,
    dto: {
      displayName?: string | null;
      iconUrl?: string | null;
      shortTagline?: string | null;
      description?: string | null;
      descriptionFa?: string | null;
      descriptionEn?: string | null;
      website?: string | null;
      whitepaperUrl?: string | null;
      twitterUrl?: string | null;
      telegramUrl?: string | null;
      explorerUrl?: string | null;
      coingeckoId?: string | null;
      visible?: boolean;
      adminNote?: string | null;
      preferredVenue?: PreferredVenue;
      /** Also persist coin_info for this base */
      syncCoinInfo?: boolean;
      priceTickSize?: number | null;
      pricePrecision?: number | null;
      minTradeQty?: number | null;
      qtyPrecision?: number | null;
      minTradeValue?: number | null;
      maxLeverage?: number | null;
      fundingIntervalHours?: number | null;
      indexPriceSources?: string | null;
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
    if (dto.shortTagline !== undefined) {
      m.shortTagline = dto.shortTagline?.trim().slice(0, 240) || null;
    }
    if (dto.description !== undefined) {
      m.description = dto.description?.trim() || null;
    }
    if (dto.descriptionFa !== undefined) {
      m.descriptionFa = dto.descriptionFa?.trim() || null;
      if (m.descriptionFa) m.description = m.descriptionFa;
    }
    if (dto.descriptionEn !== undefined) {
      m.descriptionEn = dto.descriptionEn?.trim() || null;
      // If only English was stored historically in description, migrate on save
      if (
        !m.descriptionFa &&
        m.description &&
        !/[\u0600-\u06FF]/.test(m.description)
      ) {
        m.descriptionEn = m.descriptionEn || m.description;
      }
    }
    if (dto.website !== undefined) {
      m.website = dto.website?.trim() || null;
    }
    if (dto.whitepaperUrl !== undefined) {
      m.whitepaperUrl = dto.whitepaperUrl?.trim() || null;
    }
    if (dto.twitterUrl !== undefined) {
      m.twitterUrl = dto.twitterUrl?.trim() || null;
    }
    if (dto.telegramUrl !== undefined) {
      m.telegramUrl = dto.telegramUrl?.trim() || null;
    }
    if (dto.explorerUrl !== undefined) {
      m.explorerUrl = dto.explorerUrl?.trim() || null;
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
    if (dto.priceTickSize !== undefined) {
      m.priceTickSize =
        dto.priceTickSize == null ? null : Number(dto.priceTickSize);
    }
    if (dto.pricePrecision !== undefined) {
      m.pricePrecision =
        dto.pricePrecision == null ? null : Number(dto.pricePrecision);
    }
    if (dto.minTradeQty !== undefined) {
      m.minTradeQty =
        dto.minTradeQty == null ? null : Number(dto.minTradeQty);
    }
    if (dto.qtyPrecision !== undefined) {
      m.qtyPrecision =
        dto.qtyPrecision == null ? null : Number(dto.qtyPrecision);
    }
    if (dto.minTradeValue !== undefined) {
      m.minTradeValue =
        dto.minTradeValue == null ? null : Number(dto.minTradeValue);
    }
    if (dto.maxLeverage !== undefined) {
      m.maxLeverage =
        dto.maxLeverage == null ? null : Number(dto.maxLeverage);
    }
    if (dto.fundingIntervalHours !== undefined) {
      m.fundingIntervalHours =
        dto.fundingIntervalHours == null
          ? null
          : Number(dto.fundingIntervalHours);
    }
    if (dto.indexPriceSources !== undefined) {
      m.indexPriceSources = dto.indexPriceSources?.trim() || null;
    }
    // Sensible defaults when admin leaves blank
    this.ensureTradingRuleDefaults(m);
    const saved = await this.repo.save(m);

    // Keep shared coin_info in sync (default on)
    if (dto.syncCoinInfo !== false) {
      await this.coins.upsertManual(saved.baseAsset, {
        name: saved.displayName,
        iconUrl: saved.iconUrl,
        shortTagline: saved.shortTagline,
        description: saved.description,
        descriptionFa: saved.descriptionFa,
        descriptionEn: saved.descriptionEn,
        website: saved.website,
        whitepaperUrl: saved.whitepaperUrl,
        twitterUrl: saved.twitterUrl,
        telegramUrl: saved.telegramUrl,
        explorerUrl: saved.explorerUrl,
        coingeckoId: dto.coingeckoId,
        // Don't hard-lock forever — that blocked CoinGecko logo fixes (e.g. 0G).
        manualLock: Boolean(saved.iconCustom && saved.iconUrl?.startsWith('/uploads/')),
      });
    } else if (dto.coingeckoId !== undefined) {
      await this.coins.upsertManual(saved.baseAsset, {
        coingeckoId: dto.coingeckoId,
      });
    }

    let quoteReload: QuoteReloadResult | null = null;
    const venueChanged =
      dto.preferredVenue !== undefined &&
      (dto.preferredVenue !== prevVenue ||
        saved.executionVenue !== prevExec);
    if (venueChanged && saved.kind === 'futures') {
      quoteReload = await this.reloadQuotesForMarket(saved);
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
      coin,
      quoteReload,
    };
  }

  /** AI-complete coin meta then copy onto this market row. */
  async aiCompleteMarket(canonicalKeyRaw: string) {
    const key = decodeURIComponent(canonicalKeyRaw);
    const m = await this.repo.findOne({ where: { canonicalKey: key } });
    if (!m) throw new NotFoundException(`Market ${key} not found`);

    try {
      // Fix known / broken logos before AI copy.
      await this.coins.enrichFromCoinGecko(m.baseAsset).catch(() => null);
      const coin = await this.coins.aiComplete(m.baseAsset);

      const brokenIcon =
        !m.iconUrl ||
        m.iconUrl.includes('cryptocurrency-icons') ||
        !(await probeIconUrl(m.iconUrl).catch(() => false));

      if (coin.iconUrl && (brokenIcon || !m.iconCustom)) {
        m.iconUrl = coin.iconUrl;
        m.iconCustom = true;
      }
      if (!m.displayName?.trim() && coin.name) m.displayName = coin.name;
      if (!m.shortTagline?.trim() && coin.shortTagline) {
        m.shortTagline = coin.shortTagline;
      }
      if (coin.descriptionFa?.trim()) {
        m.descriptionFa = coin.descriptionFa;
        m.description = coin.descriptionFa;
      } else if (!m.description?.trim() && coin.description) {
        m.description = coin.description;
      }
      if (coin.descriptionEn?.trim()) {
        m.descriptionEn = coin.descriptionEn;
      } else if (
        m.description &&
        !m.descriptionEn &&
        !/[\u0600-\u06FF]/.test(m.description)
      ) {
        m.descriptionEn = m.description;
      }
      if (!m.website?.trim() && coin.website) m.website = coin.website;
      if (!m.whitepaperUrl?.trim() && coin.whitepaperUrl) {
        m.whitepaperUrl = coin.whitepaperUrl;
      }
      if (!m.twitterUrl?.trim() && coin.twitterUrl) {
        m.twitterUrl = coin.twitterUrl;
      }
      if (!m.telegramUrl?.trim() && coin.telegramUrl) {
        m.telegramUrl = coin.telegramUrl;
      }
      if (!m.explorerUrl?.trim() && coin.explorerUrl) {
        m.explorerUrl = coin.explorerUrl;
      }
      m.aiEnrichedAt = new Date();
      const saved = await this.repo.save(m);
      const row =
        saved.kind === 'spot'
          ? this.toSpotRow(saved, coin)
          : this.toFuturesRow(saved, coin);
      return { ...row, coin, updatedAt: saved.updatedAt };
    } catch (err) {
      const msg = (err as Error)?.message || String(err);
      this.logger.error(`aiCompleteMarket ${key}: ${msg}`);
      throw new BadGatewayException(
        msg.includes('ECONNREFUSED')
          ? 'AI provider unreachable (proxy/network). Retry in a moment.'
          : `AI fill failed: ${msg}`,
      );
    }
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
      shortTagline: m.shortTagline ?? coin?.shortTagline ?? null,
      description: m.description ?? coin?.description ?? null,
      descriptionFa:
        m.descriptionFa ??
        coin?.descriptionFa ??
        (m.description && /[\u0600-\u06FF]/.test(m.description)
          ? m.description
          : null) ??
        null,
      descriptionEn:
        m.descriptionEn ??
        coin?.descriptionEn ??
        (m.description && !/[\u0600-\u06FF]/.test(m.description)
          ? m.description
          : null) ??
        null,
      website: m.website ?? coin?.website ?? null,
      whitepaperUrl: m.whitepaperUrl ?? coin?.whitepaperUrl ?? null,
      twitterUrl: m.twitterUrl ?? coin?.twitterUrl ?? null,
      telegramUrl: m.telegramUrl ?? coin?.telegramUrl ?? null,
      explorerUrl: m.explorerUrl ?? coin?.explorerUrl ?? null,
      coingeckoId: coin?.coingeckoId ?? null,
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
      (m.forexTier as ForexTier | null) ??
      (m.assetClass === 'forex'
        ? classifyForexTier(m.baseAsset, m.quoteAsset)
        : null);
    const cryptoSector: CryptoSectorId | null =
      (m.cryptoSector as CryptoSectorId | null) ??
      (m.assetClass === 'crypto' ? classifyCryptoSector(m.categories) : null);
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
      quoteMarket: m.quoteMarket ?? 'USDT',
      forexTier,
      cryptoSector,
      metalKind: m.metalKind ?? null,
      commodityKind: m.commodityKind ?? null,
      taxonomySource: m.taxonomySource ?? 'merged',
      taxonomyLocked: Boolean(m.taxonomyLocked),
      closingStartTime: null,
      closingEndTime: null,
      iconUrl: m.iconUrl || coin?.iconUrl || null,
      displayName: m.displayName || coin?.name || m.baseAsset,
      ...norm,
      shortTagline: m.shortTagline ?? coin?.shortTagline ?? null,
      description: m.description ?? coin?.description ?? null,
      descriptionFa:
        m.descriptionFa ??
        coin?.descriptionFa ??
        (m.description && /[\u0600-\u06FF]/.test(m.description)
          ? m.description
          : null) ??
        null,
      descriptionEn:
        m.descriptionEn ??
        coin?.descriptionEn ??
        (m.description && !/[\u0600-\u06FF]/.test(m.description)
          ? m.description
          : null) ??
        null,
      website: m.website ?? coin?.website ?? null,
      whitepaperUrl: m.whitepaperUrl ?? coin?.whitepaperUrl ?? null,
      twitterUrl: m.twitterUrl ?? coin?.twitterUrl ?? null,
      telegramUrl: m.telegramUrl ?? coin?.telegramUrl ?? null,
      explorerUrl: m.explorerUrl ?? coin?.explorerUrl ?? null,
      coingeckoId: coin?.coingeckoId ?? null,
      visible: m.visible,
      iconCustom: m.iconCustom,
      hasCustomName: Boolean(m.displayName),
      hasCustomIcon: m.iconCustom,
      adminNote: m.adminNote,
      aiEnrichedAt: m.aiEnrichedAt ? m.aiEnrichedAt.toISOString() : null,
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
      priceTickSize: m.priceTickSize,
      pricePrecision: m.pricePrecision,
      minTradeQty: m.minTradeQty,
      qtyPrecision: m.qtyPrecision,
      minTradeValue: m.minTradeValue,
      maxLeverage: m.maxLeverage,
      fundingIntervalHours: m.fundingIntervalHours,
      indexPriceSources: m.indexPriceSources,
      coinFundamentals: coin
        ? {
            marketCapRank: coin.marketCapRank,
            circulatingMarketCap: coin.circulatingMarketCap,
            fullyDilutedMarketCap: coin.fullyDilutedMarketCap,
            marketDominance: coin.marketDominance,
            circulatingSupply: coin.circulatingSupply,
            maxSupply: coin.maxSupply,
            totalSupply: coin.totalSupply,
            ath: coin.ath,
            atl: coin.atl,
            genesisDate: coin.genesisDate
              ? coin.genesisDate.toISOString()
              : null,
            fundamentalsSyncedAt: coin.fundamentalsSyncedAt
              ? coin.fundamentalsSyncedAt.toISOString()
              : null,
          }
        : null,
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
