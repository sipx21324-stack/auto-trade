import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import axios, { type AxiosInstance } from 'axios';
import { BingxConfig } from './bingx.config';
import {
  isFxPairCode,
  normalizeFuturesIdentity,
} from '../markets/tradfi-normalize';

/** Never inherit process HTTP(S)_PROXY — sandbox proxies break exchange REST. */
const http: AxiosInstance = axios.create({
  timeout: 25_000,
  proxy: false,
  validateStatus: () => true,
});

function splitSymbol(sym: string): { base: string; quote: string } {
  const parts = String(sym || '')
    .trim()
    .toUpperCase()
    .split('-')
    .filter(Boolean);
  if (parts.length < 2) return { base: parts[0] || sym, quote: 'USDT' };
  return {
    base: parts.slice(0, -1).join('-'),
    quote: parts[parts.length - 1],
  };
}

function statusLabel(raw: unknown, apiOpen?: unknown): string {
  const n = Number(raw);
  const open =
    apiOpen === true ||
    apiOpen === 'true' ||
    apiOpen === 1 ||
    apiOpen === '1' ||
    apiOpen == null;
  if (n === 1 && open) return 'TRADING';
  if (n === 0) return 'PENDING';
  return 'BREAK';
}

@Injectable()
export class BingxService {
  private readonly logger = new Logger(BingxService.name);

  private async publicGet<T = any>(
    path: string,
    params: Record<string, string | number> = {},
  ): Promise<T> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v == null || v === '') continue;
      qs.set(k, String(v));
    }
    const url = `${BingxConfig.restBaseUrl}${path}${
      qs.toString() ? `?${qs}` : ''
    }`;
    const res = await http.get(url);
    if (res.status >= 400) {
      throw new BadRequestException(
        `BingX ${path}: HTTP ${res.status}`,
      );
    }
    const body = res.data;
    if (body?.code != null && Number(body.code) !== 0) {
      throw new BadRequestException(
        `BingX ${path}: ${body.msg ?? 'error'} (code ${body.code})`,
      );
    }
    return body as T;
  }

  /**
   * Spot markets from BingX — shape matches Toobit listSpotMarkets for admin merge.
   */
  async listSpotMarkets(): Promise<{
    count: number;
    serverTime: number | null;
    symbols: Array<{
      symbol: string;
      status: string;
      baseAsset: string;
      quoteAsset: string;
      baseAssetName: string;
      quoteAssetName: string;
      allowMargin: boolean;
    }>;
  }> {
    const body = await this.publicGet<{
      data?: { symbols?: any[] };
    }>('/openApi/spot/v1/common/symbols');
    const rows = Array.isArray(body?.data?.symbols) ? body.data!.symbols! : [];
    const symbols = rows
      .map((s) => {
        const symbol = String(s.symbol ?? '').toUpperCase();
        const { base, quote } = splitSymbol(symbol);
        return {
          symbol,
          status: statusLabel(s.status, s.apiStateBuy ?? s.apiStateSell),
          baseAsset: base,
          quoteAsset: quote,
          baseAssetName: base,
          quoteAssetName: quote,
          allowMargin: false,
        };
      })
      .filter((s) => s.symbol)
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
    this.logger.debug(`BingX spot symbols: ${symbols.length}`);
    return { count: symbols.length, serverTime: Date.now(), symbols };
  }

  /**
   * USDT-M perpetual contracts — shape matches Toobit listFuturesMarkets.
   */
  async listFuturesMarkets(): Promise<{
    count: number;
    serverTime: number | null;
    categories: string[];
    assetClasses: Record<string, number>;
    contracts: Array<{
      symbol: string;
      status: string;
      underlying: string;
      quoteAsset: string;
      marginToken: string;
      inverse: boolean;
      index: string;
      contractMultiplier: number;
      categories: string[];
      isRwa: boolean;
      rwaType: string | null;
      assetClass: string;
      displayName: string | null;
      closingStartTime: string | null;
      closingEndTime: string | null;
    }>;
  }> {
    const body = await this.publicGet<{ data?: any[] }>(
      '/openApi/swap/v2/quote/contracts',
    );
    const rows = Array.isArray(body?.data) ? body.data! : [];
    const catSet = new Set<string>(['Perpetual']);
    const assetClasses: Record<string, number> = {};
    const contracts = rows
      .map((c) => {
        const symbol = String(c.symbol ?? '').toUpperCase();
        const rawUnderlying = String(c.asset ?? splitSymbol(symbol).base);
        const rawQuote = String(c.currency ?? splitSymbol(symbol).quote);
        const displayName =
          c.displayName != null ? String(c.displayName) : null;
        const id = normalizeFuturesIdentity({
          symbol,
          underlying: rawUnderlying,
          quoteAsset: rawQuote,
          displayName,
        });
        const assetClass = id.assetClass;
        assetClasses[assetClass] = (assetClasses[assetClass] ?? 0) + 1;
        const categories = ['Perpetual'];
        if (assetClass !== 'crypto') categories.push('TradFi');
        categories.forEach((x) => catSet.add(x));
        const quoteAsset = isFxPairCode(id.base) ? 'USD' : id.quote;
        return {
          symbol,
          status: statusLabel(c.status, c.apiStateOpen),
          underlying: id.base,
          quoteAsset,
          marginToken: rawQuote || 'USDT',
          inverse: false,
          index: symbol,
          contractMultiplier: Number(c.size ?? c.tradeMinQuantity ?? 0) || 0,
          categories,
          isRwa: assetClass === 'stock',
          rwaType: assetClass === 'stock' ? 'STOCK' : null,
          assetClass,
          displayName,
          closingStartTime: null,
          closingEndTime: null,
        };
      })
      .filter((c) => c.symbol)
      .sort((a, b) => a.symbol.localeCompare(b.symbol));

    this.logger.debug(`BingX futures contracts: ${contracts.length}`);
    return {
      count: contracts.length,
      serverTime: Date.now(),
      categories: [...catSet].sort(),
      assetClasses,
      contracts,
    };
  }

  async getTickers24hBulk(): Promise<
    Array<{
      symbol: string;
      last: number;
      bid: number;
      ask: number;
      change24hPct: number;
      high: number;
      low: number;
      volumeQuote: number;
    }>
  > {
    const body = await this.publicGet<{ data?: any[] }>(
      '/openApi/swap/v2/quote/ticker',
    );
    const rows = Array.isArray(body?.data) ? body.data! : [];
    return rows
      .map((row) => {
        const pctRaw = String(row.priceChangePercent ?? '0').replace(/%/g, '');
        return {
          symbol: String(row.symbol ?? '').toUpperCase(),
          last: Number(row.lastPrice ?? 0) || 0,
          bid: Number(row.bidPrice ?? 0) || 0,
          ask: Number(row.askPrice ?? 0) || 0,
          change24hPct: Number(pctRaw) || 0,
          high: Number(row.highPrice ?? 0) || 0,
          low: Number(row.lowPrice ?? 0) || 0,
          volumeQuote: Number(row.quoteVolume ?? 0) || 0,
        };
      })
      .filter((t) => t.symbol && t.last > 0);
  }

  async getSpotTicker(symbol: string): Promise<{
    symbol: string;
    last: number;
    bid: number;
    ask: number;
    change24hPct: number;
    high: number;
    low: number;
    volumeQuote: number;
  }> {
    const sym = symbol.toUpperCase();
    const body = await this.publicGet<{ data?: any }>(
      '/openApi/spot/v1/ticker/24hr',
      { symbol: sym },
    );
    const row = Array.isArray(body?.data) ? body.data[0] : body?.data;
    if (!row) {
      throw new BadRequestException(`BingX spot ticker missing for ${sym}`);
    }
    const pctRaw = String(row.priceChangePercent ?? '0').replace(/%/g, '');
    return {
      symbol: String(row.symbol ?? sym).toUpperCase(),
      last: Number(row.lastPrice ?? 0) || 0,
      bid: Number(row.bidPrice ?? 0) || 0,
      ask: Number(row.askPrice ?? 0) || 0,
      change24hPct: Number(pctRaw) || 0,
      high: Number(row.highPrice ?? 0) || 0,
      low: Number(row.lowPrice ?? 0) || 0,
      volumeQuote: Number(row.quoteVolume ?? 0) || 0,
    };
  }

  async getKlines(params: {
    symbol?: string;
    interval: string;
    limit?: number;
    /** Bar open time upper bound (ms). */
    endTime?: number;
    /** Bar open time lower bound (ms). */
    startTime?: number;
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
    const symbol = (params.symbol ?? 'BTC-USDT').toUpperCase();
    const interval = this.mapInterval(params.interval);
    const limit = Math.min(
      1440,
      Math.max(1, Number(params.limit ?? 100) || 100),
    );
    const q: Record<string, string | number> = { symbol, interval, limit };
    if (params.endTime != null && params.endTime > 0) {
      q.endTime = params.endTime < 1e12 ? params.endTime * 1000 : params.endTime;
    }
    if (params.startTime != null && params.startTime > 0) {
      q.startTime =
        params.startTime < 1e12 ? params.startTime * 1000 : params.startTime;
    }
    const body = await this.publicGet<{ data?: any[] }>(
      '/openApi/swap/v3/quote/klines',
      q,
    );
    const rows = Array.isArray(body?.data) ? body.data! : [];
    return rows
      .map((b) => ({
        time: Number(b.time ?? 0),
        open: Number(b.open ?? 0),
        high: Number(b.high ?? 0),
        low: Number(b.low ?? 0),
        close: Number(b.close ?? 0),
        volume: Number(b.volume ?? 0),
      }))
      .filter((b) => b.time > 0)
      .sort((a, b) => a.time - b.time);
  }

  /** Mark / index for a swap symbol (e.g. NCFXEUR2USD-USDT, BTC-USDT). */
  async getMarkPrice(symbol = 'BTC-USDT'): Promise<number> {
    const sym = symbol.toUpperCase();
    const body = await this.publicGet<{ data?: any }>(
      '/openApi/swap/v2/quote/premiumIndex',
      { symbol: sym },
    );
    const row = Array.isArray(body?.data) ? body.data[0] : body?.data;
    const price = Number(row?.markPrice ?? row?.indexPrice ?? 0);
    if (!(price > 0)) {
      throw new BadRequestException(`BingX mark price unavailable for ${sym}`);
    }
    return price;
  }

  async getDepth(
    symbol = 'BTC-USDT',
    limit = 20,
  ): Promise<{
    symbol: string;
    bids: Array<{ price: number; qty: number }>;
    asks: Array<{ price: number; qty: number }>;
    ts: number;
  }> {
    const sym = symbol.toUpperCase();
    const lim = Math.min(100, Math.max(5, Math.floor(Number(limit) || 20)));
    const body = await this.publicGet<{ data?: any }>(
      '/openApi/swap/v2/quote/depth',
      { symbol: sym, limit: lim },
    );
    const row = body?.data ?? body;
    const parseSide = (levels: unknown): Array<{ price: number; qty: number }> => {
      if (!Array.isArray(levels)) return [];
      return levels
        .map((lv) => {
          const price = Number(Array.isArray(lv) ? lv[0] : (lv as any)?.price);
          const qty = Number(Array.isArray(lv) ? lv[1] : (lv as any)?.qty);
          return { price, qty };
        })
        .filter((l) => l.price > 0 && l.qty > 0);
    };
    return {
      symbol: sym,
      bids: parseSide(row?.bids ?? row?.b),
      asks: parseSide(row?.asks ?? row?.a),
      ts: Number(row?.ts ?? row?.T ?? Date.now()) || Date.now(),
    };
  }

  async getRecentTrades(
    symbol = 'BTC-USDT',
    limit = 40,
  ): Promise<{
    symbol: string;
    trades: Array<{
      price: number;
      qty: number;
      time: number;
      isBuyerMaker: boolean;
      side: 'buy' | 'sell';
    }>;
  }> {
    const sym = symbol.toUpperCase();
    const lim = Math.min(100, Math.max(1, Math.floor(Number(limit) || 40)));
    const body = await this.publicGet<{ data?: any[] }>(
      '/openApi/swap/v2/quote/trades',
      { symbol: sym, limit: lim },
    );
    const rows = Array.isArray(body?.data) ? body.data! : [];
    const trades = rows
      .map((row: any) => {
        const price = Number(row.price ?? row.p ?? 0);
        const qty = Number(row.qty ?? row.q ?? row.volume ?? 0);
        const time = Number(row.time ?? row.T ?? row.t ?? 0);
        const isBuyerMaker = Boolean(
          row.isBuyerMaker ?? row.buyerMaker ?? row.m ?? false,
        );
        if (!(price > 0) || !(qty > 0)) return null;
        return {
          price,
          qty,
          time: time > 0 ? time : Date.now(),
          isBuyerMaker,
          side: (isBuyerMaker ? 'sell' : 'buy') as 'buy' | 'sell',
        };
      })
      .filter(
        (
          t,
        ): t is {
          price: number;
          qty: number;
          time: number;
          isBuyerMaker: boolean;
          side: 'buy' | 'sell';
        } => t != null,
      )
      .sort((a, b) => b.time - a.time);
    return { symbol: sym, trades };
  }

  async getSwapTicker(symbol: string): Promise<{
    symbol: string;
    last: number;
    bid: number;
    ask: number;
    change24hPct: number;
    high: number;
    low: number;
    volumeBase: number;
    volumeQuote: number;
    change: number;
  }> {
    const sym = symbol.toUpperCase();
    const body = await this.publicGet<{ data?: any }>(
      '/openApi/swap/v2/quote/ticker',
      { symbol: sym },
    );
    const row = Array.isArray(body?.data) ? body.data[0] : body?.data;
    if (!row) {
      throw new BadRequestException(`BingX swap ticker missing for ${sym}`);
    }
    const pctRaw = String(row.priceChangePercent ?? '0').replace(/%/g, '');
    const last = Number(row.lastPrice ?? 0) || 0;
    const open = Number(row.openPrice ?? 0) || 0;
    return {
      symbol: String(row.symbol ?? sym).toUpperCase(),
      last,
      bid: Number(row.bidPrice ?? last) || 0,
      ask: Number(row.askPrice ?? last) || 0,
      change24hPct: Number(pctRaw) || 0,
      high: Number(row.highPrice ?? 0) || 0,
      low: Number(row.lowPrice ?? 0) || 0,
      volumeBase: Number(row.volume ?? 0) || 0,
      volumeQuote: Number(row.quoteVolume ?? 0) || 0,
      change: open > 0 ? last - open : 0,
    };
  }

  private mapInterval(interval: string): string {
    const map: Record<string, string> = {
      '1m': '1m',
      '3m': '3m',
      '5m': '5m',
      '15m': '15m',
      '30m': '30m',
      '1h': '1h',
      '2h': '2h',
      '4h': '4h',
      '6h': '6h',
      '12h': '12h',
      '1d': '1d',
      '1w': '1w',
      '1M': '1M',
    };
    return map[interval] ?? interval;
  }

}
