import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { type AxiosRequestConfig } from 'axios';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'path';

export type UsdtTomanQuote = {
  /** تومان per 1 USDT (Bitpin USDT_IRT is already تومان) */
  usdtToman: number;
  /** ریال equivalent (تومان × ۱۰) for display/compat */
  usdtRial: number;
  source: 'bitpin' | 'fallback';
  field: 'ask' | 'price' | 'bid' | 'fallback';
  fetchedAt: string;
  stale: boolean;
};

export type ChargeAssetId = 'USDT' | 'EUR' | 'GBP';

export type FxAssetQuote = {
  id: ChargeAssetId;
  label: string;
  labelFa: string;
  /** تومان per 1 unit of asset */
  toman: number;
  /** USD per 1 unit (USDT≈1) */
  usd: number;
  source: string;
  field: string;
};

export type FxBoard = {
  usdt: FxAssetQuote;
  eur: FxAssetQuote;
  gbp: FxAssetQuote;
  fetchedAt: string;
  stale: boolean;
};

type CacheEntry = { at: number; quote: UsdtTomanQuote };
type FxCacheEntry = { at: number; board: FxBoard };
type TokenCache = { access: string; refresh: string; at: number };

/**
 * Bitpin ([bitpin.ir](https://bitpin.ir/)) market + auth client.
 * Market data is public; API key/secret used for authenticated session.
 */
@Injectable()
export class BitpinService implements OnModuleInit {
  private readonly logger = new Logger(BitpinService.name);
  private baseUrl: string;
  private apiKey = '';
  private secretKey = '';
  private readonly cacheTtlMs: number;
  private readonly fallbackToman: number;
  private readonly preferField: 'ask' | 'price' | 'bid';
  private cache: CacheEntry | null = null;
  private fxCache: FxCacheEntry | null = null;
  private tokens: TokenCache | null = null;
  private authOk = false;
  private readonly fallbackEurUsd: number;
  private readonly fallbackGbpUsd: number;

  constructor(private readonly config: ConfigService) {
    this.reloadCredentials();
    this.cacheTtlMs = Math.max(
      5_000,
      Number(this.config.get<string>('BITPIN_CACHE_TTL_MS') ?? 20_000) ||
        20_000,
    );
    this.fallbackToman = Math.max(
      1,
      Number(this.config.get<string>('WALLET_USDT_TOMAN_RATE') ?? 100_000) ||
        100_000,
    );
    const field = (
      this.config.get<string>('BITPIN_USDT_PRICE_FIELD') ?? 'ask'
    ).toLowerCase();
    this.preferField =
      field === 'price' || field === 'bid'
        ? (field as 'price' | 'bid')
        : 'ask';
    this.fallbackEurUsd = Math.max(
      0.5,
      Number(this.config.get<string>('WALLET_EUR_USD') ?? 1.15) || 1.15,
    );
    this.fallbackGbpUsd = Math.max(
      0.5,
      Number(this.config.get<string>('WALLET_GBP_USD') ?? 1.34) || 1.34,
    );
  }

  /** Reload BITPIN_* from .env (override) + ConfigService. */
  private reloadCredentials() {
    try {
      loadDotenv({
        path: resolve(process.cwd(), '.env'),
        override: true,
      });
    } catch {
      /* ignore */
    }
    this.baseUrl = (
      process.env.BITPIN_API_BASE ||
      this.config.get<string>('BITPIN_API_BASE') ||
      'https://api.bitpin.org'
    ).replace(/\/$/, '');
    this.apiKey = (
      process.env.BITPIN_API_KEY ||
      this.config.get<string>('BITPIN_API_KEY') ||
      ''
    ).trim();
    this.secretKey = (
      process.env.BITPIN_SECRET_KEY ||
      this.config.get<string>('BITPIN_SECRET_KEY') ||
      ''
    ).trim();
  }

  async onModuleInit() {
    this.reloadCredentials();
    if (!this.apiKey || !this.secretKey) {
      this.logger.warn(
        'BITPIN_API_KEY / BITPIN_SECRET_KEY missing — market quotes still work publicly',
      );
      return;
    }
    try {
      await this.ensureAuth(true);
      this.logger.log('Bitpin API authenticated');
    } catch (err) {
      this.logger.warn(
        `Bitpin auth failed (quotes still public): ${(err as Error).message}`,
      );
    }
  }

  /** Live USDT→تومان quote (cached). */
  async getUsdtTomanQuote(opts?: {
    force?: boolean;
  }): Promise<UsdtTomanQuote> {
    const now = Date.now();
    if (
      !opts?.force &&
      this.cache &&
      now - this.cache.at < this.cacheTtlMs
    ) {
      return { ...this.cache.quote, stale: false };
    }

    try {
      const quote = await this.fetchUsdtIrt();
      this.cache = { at: now, quote };
      return { ...quote, stale: false };
    } catch (err) {
      this.logger.warn(`Bitpin USDT quote failed: ${(err as Error).message}`);
      if (this.cache) return { ...this.cache.quote, stale: true };
      return this.fallbackQuote();
    }
  }

  async getUsdtTomanRate(opts?: { force?: boolean }): Promise<number> {
    return (await this.getUsdtTomanQuote(opts)).usdtToman;
  }

  /**
   * USDT/EUR/GBP → تومان board.
   * USDT from Bitpin; EUR/GBP = FX(USD) × USDT_IRT (Bitpin has no EUR_IRT/GBP_IRT).
   */
  async getFxBoard(opts?: { force?: boolean }): Promise<FxBoard> {
    const now = Date.now();
    if (
      !opts?.force &&
      this.fxCache &&
      now - this.fxCache.at < this.cacheTtlMs
    ) {
      return { ...this.fxCache.board, stale: false };
    }

    const usdtQ = await this.getUsdtTomanQuote(opts);
    const usdtToman = usdtQ.usdtToman;

    let eurUsd = this.fallbackEurUsd;
    let gbpUsd = this.fallbackGbpUsd;
    let fxSource = 'fallback';
    try {
      const fx = await this.fetchUsdCrosses();
      eurUsd = fx.eurUsd;
      gbpUsd = fx.gbpUsd;
      fxSource = fx.source;
    } catch (err) {
      this.logger.warn(`FX USD crosses failed: ${(err as Error).message}`);
    }

    const eurToman = Math.round(usdtToman * eurUsd);
    const gbpToman = Math.round(usdtToman * gbpUsd);
    const fetchedAt = new Date().toISOString();
    const board: FxBoard = {
      usdt: {
        id: 'USDT',
        label: 'USDT',
        labelFa: 'تتر',
        toman: usdtToman,
        usd: 1,
        source: usdtQ.source,
        field: usdtQ.field,
      },
      eur: {
        id: 'EUR',
        label: 'EUR',
        labelFa: 'یورو',
        toman: eurToman,
        usd: Math.round(eurUsd * 1e6) / 1e6,
        source: `${usdtQ.source}+${fxSource}`,
        field: 'EURUSD×USDT',
      },
      gbp: {
        id: 'GBP',
        label: 'GBP',
        labelFa: 'پوند',
        toman: gbpToman,
        usd: Math.round(gbpUsd * 1e6) / 1e6,
        source: `${usdtQ.source}+${fxSource}`,
        field: 'GBPUSD×USDT',
      },
      fetchedAt,
      stale: usdtQ.stale || fxSource === 'fallback',
    };
    this.fxCache = { at: now, board };
    return board;
  }

  private async fetchUsdCrosses(): Promise<{
    eurUsd: number;
    gbpUsd: number;
    source: string;
  }> {
    const res = await axios.get('https://api.frankfurter.app/latest', {
      params: { from: 'USD', to: 'EUR,GBP' },
      timeout: 10_000,
      maxRedirects: 5,
      headers: { Accept: 'application/json' },
      validateStatus: (s) => s >= 200 && s < 300,
    });
    // frankfurter from USD → EUR is how many EUR per 1 USD; we need USD per 1 EUR
    const eurPerUsd = Number(res.data?.rates?.EUR);
    const gbpPerUsd = Number(res.data?.rates?.GBP);
    if (!Number.isFinite(eurPerUsd) || eurPerUsd <= 0) {
      throw new Error('EUR rate missing');
    }
    if (!Number.isFinite(gbpPerUsd) || gbpPerUsd <= 0) {
      throw new Error('GBP rate missing');
    }
    return {
      eurUsd: 1 / eurPerUsd,
      gbpUsd: 1 / gbpPerUsd,
      source: 'frankfurter',
    };
  }

  /** Auth status for health/admin. */
  getAuthStatus() {
    this.reloadCredentials();
    return {
      configured: Boolean(this.apiKey && this.secretKey),
      authenticated: this.authOk && Boolean(this.tokens?.access),
      baseUrl: this.baseUrl,
    };
  }

  private fallbackQuote(): UsdtTomanQuote {
    return {
      usdtToman: this.fallbackToman,
      usdtRial: this.fallbackToman * 10,
      source: 'fallback',
      field: 'fallback',
      fetchedAt: new Date().toISOString(),
      stale: true,
    };
  }

  private async ensureAuth(force = false): Promise<string | null> {
    this.reloadCredentials();
    if (!this.apiKey || !this.secretKey) return null;
    const now = Date.now();
    // Access tokens typically last ~hours; refresh roughly every 50 minutes
    if (
      !force &&
      this.tokens?.access &&
      now - this.tokens.at < 50 * 60_000
    ) {
      return this.tokens.access;
    }

    const res = await axios.post(
      `${this.baseUrl}/api/v1/usr/authenticate/`,
      { api_key: this.apiKey, secret_key: this.secretKey },
      {
        timeout: 15_000,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        validateStatus: (s) => s >= 200 && s < 300,
      },
    );

    const access = res.data?.access as string | undefined;
    const refresh = res.data?.refresh as string | undefined;
    if (!access) throw new Error('Bitpin auth: no access token');

    this.tokens = { access, refresh: refresh ?? '', at: now };
    this.authOk = true;
    return access;
  }

  private async fetchUsdtIrt(): Promise<UsdtTomanQuote> {
    // Prefer order book ask (what user pays to buy USDT) for safer credit math
    if (this.preferField === 'ask' || this.preferField === 'bid') {
      try {
        const fromBook = await this.fromOrderBook();
        if (fromBook) return fromBook;
      } catch (err) {
        this.logger.debug(
          `Bitpin orderbook fallback to ticker: ${(err as Error).message}`,
        );
      }
    }
    return this.fromTicker();
  }

  private async fromOrderBook(): Promise<UsdtTomanQuote | null> {
    const res = await axios.get(
      `${this.baseUrl}/api/v1/mth/orderbook/USDT_IRT/`,
      this.publicConfig(),
    );
    const asks = res.data?.asks as [string, string][] | undefined;
    const bids = res.data?.bids as [string, string][] | undefined;
    const ask = Number(asks?.[0]?.[0]);
    const bid = Number(bids?.[0]?.[0]);

    let usdtToman: number | null = null;
    let field: UsdtTomanQuote['field'] = 'ask';
    if (this.preferField === 'bid' && Number.isFinite(bid) && bid > 0) {
      usdtToman = Math.round(bid);
      field = 'bid';
    } else if (Number.isFinite(ask) && ask > 0) {
      usdtToman = Math.round(ask);
      field = 'ask';
    } else if (Number.isFinite(bid) && bid > 0) {
      usdtToman = Math.round(bid);
      field = 'bid';
    }
    if (usdtToman == null || usdtToman < 1_000) return null;

    return {
      usdtToman,
      usdtRial: usdtToman * 10,
      source: 'bitpin',
      field,
      fetchedAt: new Date().toISOString(),
      stale: false,
    };
  }

  private async fromTicker(): Promise<UsdtTomanQuote> {
    const res = await axios.get(
      `${this.baseUrl}/api/v1/mkt/tickers/`,
      this.publicConfig(),
    );
    const rows = Array.isArray(res.data) ? res.data : [];
    const row = rows.find(
      (r: { symbol?: string }) => r?.symbol === 'USDT_IRT',
    );
    const price = Number(row?.price);
    if (!Number.isFinite(price) || price < 1_000) {
      throw new Error('USDT_IRT ticker missing/invalid');
    }
    const usdtToman = Math.round(price);
    return {
      usdtToman,
      usdtRial: usdtToman * 10,
      source: 'bitpin',
      field: 'price',
      fetchedAt: new Date().toISOString(),
      stale: false,
    };
  }

  private publicConfig(): AxiosRequestConfig {
    return {
      timeout: 12_000,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'CELORAX/1.0 (+bitpin-rate)',
      },
      validateStatus: (s) => s >= 200 && s < 300,
    };
  }
}
