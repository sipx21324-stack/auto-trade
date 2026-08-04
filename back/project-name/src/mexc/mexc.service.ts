import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import axios, { type AxiosInstance } from 'axios';
import { MexcConfig } from './mexc.config';
import {
  isFxPairCode,
  normalizeFuturesIdentity,
  parseBingxDisplayName,
} from '../markets/tradfi-normalize';

/** Never inherit process HTTP(S)_PROXY — sandbox proxies break exchange REST. */
const http: AxiosInstance = axios.create({
  timeout: 30_000,
  proxy: false,
  validateStatus: () => true,
});

const PLATE_TO_CATEGORY: Record<string, string> = {
  'mc-trade-zone-MEME': 'MEME',
  'mc-trade-zone-DeFi': 'DeFi',
  'mc-trade-zone-ai': 'AI',
  'mc-trade-zone-aiapplicationlayer': 'AI',
  'mc-trade-zone-AICompute': 'AI',
  'mc-trade-zone-aisemiconductors': 'AI',
  'mc-trade-zone-GameFi': 'GameFi',
  'mc-trade-zone-layer2': 'Layer 1/2',
  'mc-trade-zone-pow': 'PoW',
  'mc-trade-zone-nft': 'NFT',
  'mc-trade-zone-metals': 'TradFi',
  'mc-trade-zone-metalsfutures': 'TradFi',
  'mc-trade-zone-OIL': 'TradFi',
  'mc-trade-zone-Stock': 'TradFi',
  'mc-trade-zone-stockindex': 'TradFi',
  'mc-trade-zone-tradfi': 'TradFi',
  'mc-trade-zone-RWA': 'TradFi',
  'mc-trade-zone-ETF': 'TradFi',
  'mc-trade-zone-contract-new': 'New',
};

function futuresStatus(state: unknown, apiAllowed: unknown): string {
  // MEXC: state 0 = live; apiAllowed gates open-api trading
  if (Number(state) === 0 && apiAllowed !== false) return 'TRADING';
  if (Number(state) === 0) return 'BREAK';
  return 'BREAK';
}

function spotStatus(raw: unknown, spotAllowed: unknown): string {
  const s = String(raw ?? '');
  if ((s === '1' || s.toUpperCase() === 'ENABLED') && spotAllowed !== false) {
    return 'TRADING';
  }
  return 'BREAK';
}

function platesToCategories(plates: unknown): string[] {
  const cats = new Set<string>(['Perpetual']);
  const list = Array.isArray(plates) ? plates.map(String) : [];
  for (const p of list) {
    const mapped = PLATE_TO_CATEGORY[p];
    if (mapped) cats.add(mapped);
  }
  return [...cats];
}

/** Prefer clean ticker from displayNameEn: "TSLA_USDT PERPETUAL" / "GOLD(XAU)_USDT PERPETUAL". */
function mexcDisplayName(row: {
  displayNameEn?: unknown;
  displayName?: unknown;
}): string | null {
  const raw = String(row.displayNameEn ?? row.displayName ?? '')
    .trim()
    .toUpperCase();
  if (!raw) return null;
  return raw
    .replace(/\s*PERPETUAL\s*$/i, '')
    .replace(/\s+/g, '')
    .replace(/_/, '-');
}

function cleanMexcBase(base: string): string {
  return base
    .toUpperCase()
    .replace(/STOCK$/i, '')
    .replace(/^1000/, '')
    .replace(/^1000000/, '');
}

@Injectable()
export class MexcService {
  private readonly logger = new Logger(MexcService.name);

  private async getJson<T = any>(
    baseUrl: string,
    path: string,
    params: Record<string, string | number> = {},
  ): Promise<T> {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v == null || v === '') continue;
      qs.set(k, String(v));
    }
    const url = `${baseUrl}${path}${qs.toString() ? `?${qs}` : ''}`;
    const res = await http.get(url);
    if (res.status >= 400) {
      throw new BadRequestException(`MEXC ${path}: HTTP ${res.status}`);
    }
    return res.data as T;
  }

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
    const body = await this.getJson<{
      symbols?: any[];
      serverTime?: number;
    }>(MexcConfig.spotBaseUrl, '/api/v3/exchangeInfo');
    const rows = Array.isArray(body?.symbols) ? body.symbols! : [];
    const symbols = rows
      .map((s) => {
        const base = String(s.baseAsset ?? '').toUpperCase();
        const quote = String(s.quoteAsset ?? '').toUpperCase();
        const symbol = String(s.symbol ?? `${base}${quote}`).toUpperCase();
        return {
          symbol,
          status: spotStatus(s.status, s.isSpotTradingAllowed),
          baseAsset: base,
          quoteAsset: quote,
          baseAssetName: base,
          quoteAssetName: quote,
          allowMargin: false,
        };
      })
      .filter((s) => s.symbol && s.baseAsset && s.quoteAsset)
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
    this.logger.debug(`MEXC spot symbols: ${symbols.length}`);
    return {
      count: symbols.length,
      serverTime: body?.serverTime != null ? Number(body.serverTime) : Date.now(),
      symbols,
    };
  }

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
    const body = await this.getJson<{
      success?: boolean;
      data?: any[];
    }>(MexcConfig.futuresBaseUrl, '/api/v1/contract/detail');
    const rows = Array.isArray(body?.data) ? body.data! : [];
    const catSet = new Set<string>(['Perpetual']);
    const assetClasses: Record<string, number> = {};

    const contracts = rows
      .map((c) => {
        const symbol = String(c.symbol ?? '').toUpperCase();
        const rawQuote = String(
          c.quoteCoin ?? c.settleCoin ?? 'USDT',
        ).toUpperCase();
        const displayName = mexcDisplayName(c);
        const fromDisplay = parseBingxDisplayName(displayName);
        const rawBase =
          fromDisplay?.base ||
          cleanMexcBase(String(c.baseCoin ?? ''));
        const categories = platesToCategories(c.conceptPlate);
        categories.forEach((x) => catSet.add(x));

        const id = normalizeFuturesIdentity({
          symbol,
          underlying: rawBase,
          quoteAsset: fromDisplay?.quote || rawQuote,
          displayName,
          categories,
        });
        const base = id.base.replace(/STOCK$/i, '');
        const assetClass = id.assetClass;
        assetClasses[assetClass] = (assetClasses[assetClass] ?? 0) + 1;
        const quoteAsset = isFxPairCode(base) ? 'USD' : id.quote || rawQuote;

        return {
          symbol,
          status: futuresStatus(c.state, c.apiAllowed),
          underlying: base,
          quoteAsset,
          marginToken: String(c.settleCoin ?? rawQuote).toUpperCase(),
          inverse: false,
          index: symbol,
          contractMultiplier: Number(c.contractSize ?? 0) || 0,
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

    this.logger.debug(`MEXC futures contracts: ${contracts.length}`);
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
    const body = await this.getJson<{ success?: boolean; data?: any[] }>(
      MexcConfig.futuresBaseUrl,
      '/api/v1/contract/ticker',
    );
    const rows = Array.isArray(body?.data) ? body.data! : [];
    return rows
      .map((row) => ({
        symbol: String(row.symbol ?? '').toUpperCase(),
        last: Number(row.lastPrice ?? 0) || 0,
        bid: Number(row.bid1 ?? 0) || 0,
        ask: Number(row.ask1 ?? 0) || 0,
        change24hPct: (Number(row.riseFallRate ?? 0) || 0) * 100,
        high: Number(row.high24Price ?? 0) || 0,
        low: Number(row.lower24Price ?? 0) || 0,
        volumeQuote: Number(row.amount24 ?? 0) || 0,
      }))
      .filter((t) => t.symbol && t.last > 0);
  }

  async getSpotTickers24hBulk(): Promise<
    Array<{ symbol: string; last: number }>
  > {
    const body = await this.getJson<any[]>(
      MexcConfig.spotBaseUrl,
      '/api/v3/ticker/24hr',
    );
    const rows = Array.isArray(body) ? body : [];
    return rows
      .map((row) => ({
        symbol: String(row.symbol ?? '').toUpperCase(),
        last: Number(row.lastPrice ?? 0) || 0,
      }))
      .filter((t) => t.symbol && t.last > 0);
  }

  async getContractTicker(symbol: string): Promise<{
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
    const body = await this.getJson<{ success?: boolean; data?: any }>(
      MexcConfig.futuresBaseUrl,
      `/api/v1/contract/ticker/${encodeURIComponent(sym)}`,
    );
    const row = body?.data ?? body;
    if (!row || !(Number(row.lastPrice ?? 0) > 0)) {
      // Fallback: scan bulk book
      const bulk = await this.getTickers24hBulk();
      const hit = bulk.find((t) => t.symbol === sym);
      if (!hit) {
        throw new BadRequestException(`MEXC ticker missing for ${sym}`);
      }
      return {
        symbol: hit.symbol,
        last: hit.last,
        bid: hit.bid,
        ask: hit.ask,
        change24hPct: hit.change24hPct,
        high: hit.high,
        low: hit.low,
        volumeBase: 0,
        volumeQuote: hit.volumeQuote,
        change: 0,
      };
    }
    return {
      symbol: String(row.symbol ?? sym).toUpperCase(),
      last: Number(row.lastPrice ?? 0) || 0,
      bid: Number(row.bid1 ?? 0) || 0,
      ask: Number(row.ask1 ?? 0) || 0,
      change24hPct: (Number(row.riseFallRate ?? 0) || 0) * 100,
      high: Number(row.high24Price ?? 0) || 0,
      low: Number(row.lower24Price ?? 0) || 0,
      volumeBase: Number(row.volume24 ?? 0) || 0,
      volumeQuote: Number(row.amount24 ?? 0) || 0,
      change: Number(row.riseFallValue ?? 0) || 0,
    };
  }

  /** Futures klines — interval Min60 ≈ 1h. Time may be seconds or ms. */
  async getKlines(params: {
    symbol?: string;
    interval: string;
    limit?: number;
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
    const symbol = (params.symbol ?? 'BTC_USDT').toUpperCase();
    const interval = this.mapInterval(params.interval);
    const limit = Math.min(
      500,
      Math.max(1, Number(params.limit ?? 168) || 168),
    );
    const body = await this.getJson<{ success?: boolean; data?: any }>(
      MexcConfig.futuresBaseUrl,
      `/api/v1/contract/kline/${encodeURIComponent(symbol)}`,
      { interval },
    );
    const raw = body?.data;
    let rows: any[] = [];
    if (Array.isArray(raw)) rows = raw;
    else if (raw && typeof raw === 'object') {
      // Some MEXC payloads return column arrays
      const times = raw.time ?? raw.t;
      if (Array.isArray(times)) {
        rows = times.map((t: number, i: number) => ({
          time: t,
          open: raw.open?.[i] ?? raw.o?.[i],
          high: raw.high?.[i] ?? raw.h?.[i],
          low: raw.low?.[i] ?? raw.l?.[i],
          close: raw.close?.[i] ?? raw.c?.[i],
          volume: raw.vol?.[i] ?? raw.v?.[i] ?? raw.volume?.[i],
        }));
      }
    }
    const bars = rows
      .map((b) => {
        const timeRaw = Number(b.time ?? b.t ?? 0);
        const time = timeRaw > 0 && timeRaw < 1e12 ? timeRaw * 1000 : timeRaw;
        return {
          time,
          open: Number(b.open ?? b.o ?? 0),
          high: Number(b.high ?? b.h ?? 0),
          low: Number(b.low ?? b.l ?? 0),
          close: Number(b.close ?? b.c ?? 0),
          volume: Number(b.vol ?? b.volume ?? b.v ?? 0),
        };
      })
      .filter((b) => b.time > 0 && b.close > 0)
      .sort((a, b) => a.time - b.time);
    return bars.slice(-limit);
  }

  private mapInterval(interval: string): string {
    const map: Record<string, string> = {
      '1m': 'Min1',
      '5m': 'Min5',
      '15m': 'Min15',
      '30m': 'Min30',
      '1h': 'Min60',
      '60': 'Min60',
      '4h': 'Hour4',
      '8h': 'Hour8',
      '1d': 'Day1',
      '1w': 'Week1',
      Min1: 'Min1',
      Min5: 'Min5',
      Min15: 'Min15',
      Min30: 'Min30',
      Min60: 'Min60',
      Hour4: 'Hour4',
      Hour8: 'Hour8',
      Day1: 'Day1',
      Week1: 'Week1',
    };
    return map[interval] ?? 'Min60';
  }
}
