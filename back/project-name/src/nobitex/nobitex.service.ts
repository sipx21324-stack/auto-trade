import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { type AxiosRequestConfig } from 'axios';

export type UsdtTomanQuote = {
  /** تومان per 1 USDT */
  usdtToman: number;
  /** ریال per 1 USDT (Nobitex raw) */
  usdtRial: number;
  source: 'nobitex' | 'fallback';
  field: 'bestSell' | 'latest' | 'bestBuy' | 'fallback';
  fetchedAt: string;
  stale: boolean;
};

type CacheEntry = {
  at: number;
  quote: UsdtTomanQuote;
};

/**
 * Independent Nobitex market-data client.
 * USDT/IRT on Nobitex is quoted as usdt-rls (rial). تومان = ریال / 10.
 */
@Injectable()
export class NobitexService {
  private readonly logger = new Logger(NobitexService.name);
  private readonly baseUrl: string;
  private readonly cacheTtlMs: number;
  private readonly fallbackToman: number;
  /** Prefer buy-side (bestSell) so credit is not above market ask. */
  private readonly preferField: 'bestSell' | 'latest' | 'bestBuy';
  private readonly httpProxy?: string;
  private cache: CacheEntry | null = null;

  constructor(private readonly config: ConfigService) {
    this.baseUrl = (
      this.config.get<string>('NOBITEX_API_BASE') ?? 'https://api.nobitex.ir'
    ).replace(/\/$/, '');
    this.cacheTtlMs = Math.max(
      5_000,
      Number(this.config.get<string>('NOBITEX_CACHE_TTL_MS') ?? 30_000) ||
        30_000,
    );
    this.fallbackToman = Math.max(
      1,
      Number(this.config.get<string>('WALLET_USDT_TOMAN_RATE') ?? 100_000) ||
        100_000,
    );
    const field = (
      this.config.get<string>('NOBITEX_USDT_PRICE_FIELD') ?? 'bestSell'
    ).toLowerCase();
    this.preferField =
      field === 'latest' || field === 'bestbuy'
        ? field === 'bestbuy'
          ? 'bestBuy'
          : 'latest'
        : 'bestSell';
    this.httpProxy =
      this.config.get<string>('NOBITEX_HTTP_PROXY')?.trim() || undefined;
  }

  /** Public: live (or cached / fallback) USDT→تومان quote. */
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
      const quote = await this.fetchFromNobitex();
      this.cache = { at: now, quote };
      return { ...quote, stale: false };
    } catch (err) {
      this.logger.warn(
        `Nobitex USDT quote failed: ${(err as Error).message}`,
      );
      if (this.cache) {
        return { ...this.cache.quote, stale: true };
      }
      return this.fallbackQuote();
    }
  }

  /** تومان per 1 USDT — convenience for credit math. */
  async getUsdtTomanRate(opts?: { force?: boolean }): Promise<number> {
    const q = await this.getUsdtTomanQuote(opts);
    return q.usdtToman;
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

  private async fetchFromNobitex(): Promise<UsdtTomanQuote> {
    const url = `${this.baseUrl}/market/stats`;
    const axiosConfig: AxiosRequestConfig = {
      params: { srcCurrency: 'usdt', dstCurrency: 'rls' },
      timeout: 12_000,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'CELORAX/1.0 (+wallet-rate)',
      },
      validateStatus: (s) => s >= 200 && s < 300,
    };

    if (this.httpProxy) {
      try {
        const u = new URL(this.httpProxy);
        axiosConfig.proxy = {
          protocol: u.protocol.replace(':', ''),
          host: u.hostname,
          port: Number(u.port || (u.protocol === 'https:' ? 443 : 80)),
          ...(u.username
            ? {
                auth: {
                  username: decodeURIComponent(u.username),
                  password: decodeURIComponent(u.password),
                },
              }
            : {}),
        };
      } catch {
        this.logger.warn(`Invalid NOBITEX_HTTP_PROXY: ${this.httpProxy}`);
      }
    }

    const res = await axios.get(url, axiosConfig);
    return this.parseStats(res.data);
  }

  private parseStats(data: any): UsdtTomanQuote {
    const stats =
      data?.stats?.['usdt-rls'] ?? data?.stats?.['USDT-RLS'] ?? null;
    if (!stats || typeof stats !== 'object') {
      throw new Error('usdt-rls missing in Nobitex stats');
    }

    const pick = (key: string): number | null => {
      const raw = stats[key];
      const n = Number(String(raw ?? '').replace(/,/g, ''));
      return Number.isFinite(n) && n > 0 ? n : null;
    };

    const order: Array<'bestSell' | 'latest' | 'bestBuy'> = [
      this.preferField,
      'bestSell',
      'latest',
      'bestBuy',
    ];
    const seen = new Set<string>();
    let usdtRial: number | null = null;
    let field: UsdtTomanQuote['field'] = 'latest';
    for (const f of order) {
      if (seen.has(f)) continue;
      seen.add(f);
      const v = pick(f);
      if (v != null) {
        usdtRial = v;
        field = f;
        break;
      }
    }
    if (usdtRial == null) {
      throw new Error('No usable USDT/RLS price fields');
    }

    // Nobitex quotes IRT pairs in ریال
    const usdtToman = Math.round(usdtRial / 10);
    if (usdtToman < 1_000) {
      throw new Error(`Implausible USDT toman rate: ${usdtToman}`);
    }

    return {
      usdtToman,
      usdtRial: Math.round(usdtRial),
      source: 'nobitex',
      field,
      fetchedAt: new Date().toISOString(),
      stale: false,
    };
  }
}
