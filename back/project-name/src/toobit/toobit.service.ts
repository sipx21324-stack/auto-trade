import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import axios, { type AxiosInstance } from 'axios';
import * as crypto from 'crypto';
import { ToobitConfig } from './toobit.config';
import {
  classifyTradFiCode,
  isFxPairCode,
  normalizeFuturesIdentity,
} from '../markets/tradfi-normalize';

/** Never inherit process HTTP(S)_PROXY — sandbox proxies break exchange REST. */
const http: AxiosInstance = axios.create({
  timeout: 20_000,
  proxy: false,
  validateStatus: () => true,
});

type NetworkKey = 'bep20' | 'erc20' | 'trc20';

const CHAIN_FOR_NETWORK: Record<NetworkKey, string[]> = {
  bep20: ['BSC', 'BEP20', 'BNB'],
  erc20: ['ETH', 'ERC20'],
  trc20: ['TRX', 'TRC20'],
};

@Injectable()
export class ToobitService {
  private readonly logger = new Logger(ToobitService.name);

  private ensureKeys() {
    if (!ToobitConfig.apiKey || !ToobitConfig.secretKey) {
      throw new BadRequestException(
        'TOOBIT_API_KEY / TOOBIT_SECRET_KEY not configured',
      );
    }
  }

  /**
   * Toobit HMAC: sign query string in insertion order (do NOT alphabet-sort).
   * Docs: parameter order in request must match signature calculation order.
   */
  private signParams(
    params: Record<string, string | number>,
  ): { query: string; headers: Record<string, string> } {
    this.ensureKeys();
    const ordered: Record<string, string | number> = { ...params };
    if (ordered.timestamp == null) {
      ordered.timestamp = Date.now();
    }
    if (ordered.recvWindow == null) {
      ordered.recvWindow = ToobitConfig.recvWindow;
    }

    const toSign = Object.entries(ordered)
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    const signature = crypto
      .createHmac('sha256', ToobitConfig.secretKey)
      .update(toSign)
      .digest('hex');

    const query = `${toSign}&signature=${signature}`;
    return {
      query,
      headers: {
        'X-BB-APIKEY': ToobitConfig.apiKey,
      },
    };
  }

  private async signedGet(path: string, params: Record<string, string | number> = {}) {
    const { query, headers } = this.signParams(params);
    const url = `${ToobitConfig.restBaseUrl}${path}?${query}`;
    const res = await http.get(url, { headers });
    return { status: res.status, body: res.data };
  }

  private async signedPost(path: string, params: Record<string, string | number> = {}) {
    const { query, headers } = this.signParams(params);
    const url = `${ToobitConfig.restBaseUrl}${path}`;
    const res = await http.post(url, query, {
      headers: {
        ...headers,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });
    return { status: res.status, body: res.data };
  }

  private assertOk(status: number, body: any, label: string) {
    if (status >= 200 && status < 300 && body?.code == null) return;
    // Some endpoints return { code: 0 } or bare objects without code
    if (status >= 200 && status < 300) {
      if (body?.code === 0 || body?.code === '0' || body?.code === 200) return;
      if (body?.msg && body?.code != null && Number(body.code) !== 0) {
        throw new BadRequestException(
          `Toobit ${label}: ${body.msg} (code ${body.code})`,
        );
      }
      // Success payloads without error code (account, deposit address, order)
      if (body?.address != null || body?.balances != null || body?.orderId != null) {
        return;
      }
      if (body?.code != null && Number(body.code) !== 0) {
        throw new BadRequestException(
          `Toobit ${label}: ${body.msg ?? JSON.stringify(body)}`,
        );
      }
      return;
    }
    throw new BadRequestException(
      `Toobit ${label} HTTP ${status}: ${typeof body === 'string' ? body.slice(0, 200) : JSON.stringify(body)}`,
    );
  }

  async getSpotUsdt(): Promise<{ usable: number; total: number; raw: unknown }> {
    const all = await this.getSpotBalances();
    const usdt = all.balances.find((b) => b.asset === 'USDT');
    return {
      usable: usdt?.free ?? 0,
      total: usdt?.total ?? 0,
      raw: all.raw,
    };
  }

  /** All spot balances on the master Toobit account. */
  async getSpotBalances(): Promise<{
    balances: Array<{ asset: string; free: number; locked: number; total: number }>;
    raw: unknown;
  }> {
    const { status, body } = await this.signedGet('/api/v1/account');
    this.assertOk(status, body, 'account');
    const rows: any[] = Array.isArray(body?.balances) ? body.balances : [];
    const balances = rows
      .map((r) => {
        const asset = String(r?.coin ?? r?.asset ?? '').toUpperCase();
        const free = Number(r?.free ?? 0) || 0;
        const locked = Number(r?.locked ?? 0) || 0;
        return { asset, free, locked, total: free + locked };
      })
      .filter((b) => b.asset && b.total > 0);
    return { balances, raw: body };
  }

  async getSpotAsset(
    asset: string,
  ): Promise<{ asset: string; free: number; locked: number; total: number }> {
    const coin = asset.toUpperCase();
    const { balances } = await this.getSpotBalances();
    return (
      balances.find((b) => b.asset === coin) ?? {
        asset: coin,
        free: 0,
        locked: 0,
        total: 0,
      }
    );
  }

  async getDepositAddress(
    coin = 'USDT',
    network: NetworkKey = 'bep20',
  ): Promise<{
    address: string;
    memo: string | null;
    coin: string;
    chainType: string;
    minQuantity: string | null;
    canDeposit: boolean;
  }> {
    const variants = CHAIN_FOR_NETWORK[network] ?? ['BSC'];
    let lastErr: unknown = null;
    for (const chainType of variants) {
      try {
        const { status, body } = await this.signedGet(
          '/api/v1/account/deposit/address',
          { coin, chainType },
        );
        if (status >= 200 && status < 300 && body?.address) {
          return {
            address: String(body.address),
            memo: body.addressExt ? String(body.addressExt) : null,
            coin,
            chainType: String(body.chainType ?? chainType),
            minQuantity:
              body.minQuantity != null ? String(body.minQuantity) : null,
            canDeposit: Boolean(body.canDeposit ?? true),
          };
        }
        lastErr = { status, body };
      } catch (err) {
        lastErr = err;
      }
    }
    throw new BadRequestException(
      `Toobit deposit address failed for ${coin}/${network}: ${JSON.stringify(lastErr)}`,
    );
  }

  /**
   * Public spot/futures 24hr tickers.
   * Without symbol, Toobit usually returns the full book (array).
   * Note: bare `/quote/v1/ticker/24hr` is spot-only; futures live under
   * `/quote/v1/contract/ticker/24hr`.
   */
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
    const [spot, futures] = await Promise.all([
      this.fetchTickerBook(`${ToobitConfig.restBaseUrl}/quote/v1/ticker/24hr`),
      this.fetchTickerBook(
        `${ToobitConfig.restBaseUrl}/quote/v1/contract/ticker/24hr`,
      ),
    ]);
    const bySym = new Map<string, (typeof spot)[number]>();
    for (const t of [...spot, ...futures]) {
      bySym.set(t.symbol, t);
    }
    return [...bySym.values()];
  }

  /** Futures / perpetual tickers only. */
  async getFuturesTickers24hBulk() {
    return this.fetchTickerBook(
      `${ToobitConfig.restBaseUrl}/quote/v1/contract/ticker/24hr`,
    );
  }

  private async fetchTickerBook(url: string): Promise<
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
    const res = await http.get(url);
    if (res.status >= 400 || res.data == null) {
      throw new BadRequestException(
        `Toobit ticker book failed (${url}): HTTP ${res.status}`,
      );
    }
    const rows = Array.isArray(res.data) ? res.data : [res.data];
    return rows
      .map((row: any) => {
        const pcp = Number(row.pcp ?? 0);
        return {
          symbol: String(row.s ?? row.symbol ?? '').toUpperCase(),
          last: Number(row.c ?? row.p ?? 0) || 0,
          bid: Number(row.b ?? row.c ?? 0) || 0,
          ask: Number(row.a ?? row.c ?? 0) || 0,
          change24hPct: Math.abs(pcp) < 1 && pcp !== 0 ? pcp * 100 : pcp,
          high: Number(row.h ?? 0) || 0,
          low: Number(row.l ?? 0) || 0,
          volumeQuote: Number(row.qv ?? 0) || 0,
        };
      })
      .filter((t) => t.symbol && t.last > 0);
  }

  /**
   * Public spot ticker (quote API).
   * `pcp` is a fraction (0.0207 ≈ +2.07%).
   */
  async getSpotTicker(symbol = 'BTCUSDT'): Promise<{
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
    raw: unknown;
  }> {
    const sym = symbol.toUpperCase().replace('/', '');
    const url = `${ToobitConfig.restBaseUrl}/quote/v1/ticker/24hr?symbol=${encodeURIComponent(sym)}`;
    const res = await http.get(url);
    const row = Array.isArray(res.data) ? res.data[0] : res.data;
    if (!row || res.status >= 400) {
      throw new BadRequestException(
        `Toobit spot ticker failed for ${sym}: HTTP ${res.status}`,
      );
    }
    const pcp = Number(row.pcp ?? 0);
    return {
      symbol: String(row.s ?? sym),
      last: Number(row.c ?? 0) || 0,
      bid: Number(row.b ?? row.c ?? 0) || 0,
      ask: Number(row.a ?? row.c ?? 0) || 0,
      change24hPct: Math.abs(pcp) < 1 && pcp !== 0 ? pcp * 100 : pcp,
      high: Number(row.h ?? 0) || 0,
      low: Number(row.l ?? 0) || 0,
      volumeBase: Number(row.v ?? 0) || 0,
      volumeQuote: Number(row.qv ?? 0) || 0,
      change: Number(row.p ?? row.cp ?? 0) || 0,
      raw: row,
    };
  }

  /** Futures / perpetual 24hr ticker (contract book). */
  async getFuturesTicker(symbol = 'BTC-SWAP-USDT'): Promise<{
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
    raw: unknown;
  }> {
    const sym = symbol.toUpperCase();
    const url = `${ToobitConfig.restBaseUrl}/quote/v1/contract/ticker/24hr?symbol=${encodeURIComponent(sym)}`;
    const res = await http.get(url);
    const row = Array.isArray(res.data) ? res.data[0] : res.data;
    if (!row || res.status >= 400) {
      throw new BadRequestException(
        `Toobit futures ticker failed for ${sym}: HTTP ${res.status}`,
      );
    }
    const pcp = Number(row.pcp ?? 0);
    return {
      symbol: String(row.s ?? row.symbol ?? sym),
      last: Number(row.c ?? row.p ?? 0) || 0,
      bid: Number(row.b ?? row.c ?? 0) || 0,
      ask: Number(row.a ?? row.c ?? 0) || 0,
      change24hPct: Math.abs(pcp) < 1 && pcp !== 0 ? pcp * 100 : pcp,
      high: Number(row.h ?? 0) || 0,
      low: Number(row.l ?? 0) || 0,
      volumeBase: Number(row.v ?? 0) || 0,
      volumeQuote: Number(row.qv ?? 0) || 0,
      change: Number(row.p ?? row.cp ?? 0) || 0,
      raw: row,
    };
  }

  /**
   * Recent market trades (spot or USDT-M futures).
   * Docs: GET /quote/v1/trades?symbol=BTC-SWAP-USDT&limit=60
   */
  async getRecentTrades(
    symbol = 'BTC-SWAP-USDT',
    limit = 40,
  ): Promise<{
    symbol: string;
    trades: Array<{
      price: number;
      qty: number;
      time: number;
      /** true = buyer is maker → aggressive sell */
      isBuyerMaker: boolean;
      side: 'buy' | 'sell';
    }>;
  }> {
    const sym = symbol.toUpperCase().replace('/', '');
    const lim = Math.min(60, Math.max(1, Math.floor(Number(limit) || 40)));
    const url = `${ToobitConfig.restBaseUrl}/quote/v1/trades?symbol=${encodeURIComponent(sym)}&limit=${lim}`;
    const res = await http.get(url);
    if (res.status >= 400 || res.data == null) {
      throw new BadRequestException(
        `Toobit trades failed for ${sym}: HTTP ${res.status}`,
      );
    }
    const rows = Array.isArray(res.data) ? res.data : [];
    const trades = rows
      .map((row: any) => {
        const price = Number(row.p ?? row.price ?? 0);
        const qty = Number(row.q ?? row.qty ?? 0);
        const time = Number(row.t ?? row.time ?? 0);
        const isBuyerMaker = Boolean(row.ibm ?? row.isBuyerMaker ?? false);
        if (!(price > 0) || !(qty > 0) || !(time > 0)) return null;
        return {
          price,
          qty,
          time,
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

  /**
   * Public order book depth (spot or USDT-M futures).
   * Docs: GET /quote/v1/depth?symbol=BTCUSDT|BTC-SWAP-USDT&limit=20
   */
  async getSpotDepth(
    symbol = 'BTCUSDT',
    limit = 20,
  ): Promise<{
    symbol: string;
    bids: Array<{ price: number; qty: number }>;
    asks: Array<{ price: number; qty: number }>;
    ts: number;
  }> {
    const sym = symbol.toUpperCase().replace('/', '');
    const lim = Math.min(100, Math.max(5, Math.floor(Number(limit) || 20)));
    const url = `${ToobitConfig.restBaseUrl}/quote/v1/depth?symbol=${encodeURIComponent(sym)}&limit=${lim}`;
    const res = await http.get(url);
    const row = res.data;
    if (!row || res.status >= 400) {
      throw new BadRequestException(
        `Toobit spot depth failed for ${sym}: HTTP ${res.status}`,
      );
    }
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
      bids: parseSide(row.b ?? row.bids),
      asks: parseSide(row.a ?? row.asks),
      ts: Number(row.t ?? Date.now()) || Date.now(),
    };
  }

  /**
   * Spot market order.
   * BUY  → quantity = quote USDT to spend
   * SELL → quantity = base amount
   */
  async placeSpotMarketOrder(params: {
    symbol?: string;
    side: 'BUY' | 'SELL';
    quantity: number;
  }): Promise<{
    orderId: string;
    symbol: string;
    side: string;
    status: string;
    origQty: string;
    executedQty: string;
    cummulativeQuoteQty: string;
    raw: unknown;
  }> {
    if (!ToobitConfig.liveOrdersEnabled) {
      throw new BadRequestException(
        'Toobit live orders disabled (TOOBIT_LIVE_ORDERS=0)',
      );
    }
    const symbol = (params.symbol ?? 'BTCUSDT').toUpperCase().replace('/', '');
    const quantity = Number(params.quantity);
    if (!(quantity > 0)) {
      throw new BadRequestException('quantity must be > 0');
    }

    const { status, body } = await this.signedPost('/api/v1/spot/order', {
      symbol,
      side: params.side,
      type: 'MARKET',
      quantity: String(quantity),
    });

    this.logger.log(
      `Toobit ${params.side} MARKET ${quantity} ${symbol} → HTTP ${status} ${JSON.stringify(body)}`,
    );

    if (
      !(status >= 200 && status < 300) ||
      (body?.code != null && Number(body.code) !== 0)
    ) {
      throw new BadRequestException(
        `Toobit order failed: ${body?.msg ?? JSON.stringify(body)}`,
      );
    }
    if (!body?.orderId && !body?.clientOrderId) {
      throw new BadRequestException(
        `Toobit order unexpected response: ${JSON.stringify(body)}`,
      );
    }

    return {
      orderId: String(body.orderId ?? ''),
      symbol: String(body.symbol ?? symbol),
      side: String(body.side ?? params.side),
      status: String(body.status ?? ''),
      origQty: String(body.origQty ?? quantity),
      executedQty: String(body.executedQty ?? ''),
      cummulativeQuoteQty: String(
        body.cummulativeQuoteQty ?? body.cumQuoteQty ?? '',
      ),
      raw: body,
    };
  }

  /** Public: USDT chain list from exchangeInfo (for diagnostics). */
  async getUsdtChains(): Promise<Array<{ chainType: string; allowDeposit: boolean }>> {
    const info = await this.getExchangeInfoRaw();
    const coins = info?.coins ?? [];
    const usdt = coins.find(
      (c: any) => String(c?.coinId ?? c?.coinName ?? '').toUpperCase() === 'USDT',
    );
    return (usdt?.chainTypes ?? []).map((c: any) => ({
      chainType: String(c.chainType),
      allowDeposit: Boolean(c.allowDeposit),
    }));
  }

  private exchangeInfoCache: { at: number; data: any } | null = null;

  /** Cached public exchangeInfo (spot symbols + futures contracts). */
  async getExchangeInfoRaw(): Promise<any> {
    const now = Date.now();
    if (this.exchangeInfoCache && now - this.exchangeInfoCache.at < 60_000) {
      return this.exchangeInfoCache.data;
    }
    const res = await http.get(`${ToobitConfig.restBaseUrl}/api/v1/exchangeInfo`);
    if (res.status >= 400 || !res.data) {
      throw new BadRequestException(
        `Toobit exchangeInfo failed: HTTP ${res.status}`,
      );
    }
    this.exchangeInfoCache = { at: now, data: res.data };
    return res.data;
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
    const info = await this.getExchangeInfoRaw();
    const rows: any[] = Array.isArray(info?.symbols) ? info.symbols : [];
    const symbols = rows
      .map((s) => ({
        symbol: String(s.symbol ?? ''),
        status: String(s.status ?? ''),
        baseAsset: String(s.baseAsset ?? ''),
        quoteAsset: String(s.quoteAsset ?? ''),
        baseAssetName: String(s.baseAssetName ?? s.baseAsset ?? ''),
        quoteAssetName: String(s.quoteAssetName ?? s.quoteAsset ?? ''),
        allowMargin: Boolean(s.allowMargin),
      }))
      .filter((s) => s.symbol)
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
    return {
      count: symbols.length,
      serverTime: info?.serverTime != null ? Number(info.serverTime) : null,
      symbols,
    };
  }

  /**
   * Futures / perpetual contracts from exchangeInfo.
   * `assetClass` groups TradFi: crypto | forex | metal | stock | index | commodity.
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
      closingStartTime: string | null;
      closingEndTime: string | null;
    }>;
  }> {
    const info = await this.getExchangeInfoRaw();
    const rows: any[] = Array.isArray(info?.contracts) ? info.contracts : [];
    const catSet = new Set<string>();
    const assetClasses: Record<string, number> = {};
    const contracts = rows
      .map((c) => {
        const categories = Array.isArray(c.categories)
          ? c.categories.map((x: unknown) => String(x)).filter(Boolean)
          : [];
        categories.forEach((x) => catSet.add(x));
        const symbol = String(c.symbol ?? '');
        const rawUnderlying = String(c.underlying ?? '');
        const rawQuote = String(c.quoteAsset ?? '');
        const id = normalizeFuturesIdentity({
          symbol,
          underlying: rawUnderlying,
          quoteAsset: rawQuote,
          categories,
        });
        const assetClass = this.classifyFuturesAsset({
          underlying: id.base,
          categories,
          isRwa: Boolean(c.isRwa),
          rwaType: c.rwaType != null ? String(c.rwaType) : null,
          symbol,
          hintedClass: id.assetClass,
        });
        assetClasses[assetClass] = (assetClasses[assetClass] ?? 0) + 1;
        const quoteAsset = isFxPairCode(id.base) ? 'USD' : id.quote || rawQuote;
        return {
          symbol,
          status: String(c.status ?? ''),
          underlying: id.base || rawUnderlying,
          quoteAsset,
          marginToken: String(c.marginToken ?? ''),
          inverse: Boolean(c.inverse),
          index: String(c.index ?? ''),
          contractMultiplier: Number(c.contractMultiplier ?? 0) || 0,
          categories,
          isRwa: Boolean(c.isRwa),
          rwaType: c.rwaType != null ? String(c.rwaType) : null,
          assetClass,
          closingStartTime:
            c.closingStartTime != null ? String(c.closingStartTime) : null,
          closingEndTime:
            c.closingEndTime != null ? String(c.closingEndTime) : null,
        };
      })
      .filter((c) => c.symbol)
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
    return {
      count: contracts.length,
      serverTime: info?.serverTime != null ? Number(info.serverTime) : null,
      categories: [...catSet].sort(),
      assetClasses,
      contracts,
    };
  }

  private classifyFuturesAsset(params: {
    underlying: string;
    categories: string[];
    isRwa: boolean;
    rwaType: string | null;
    symbol: string;
    hintedClass?: string;
  }): string {
    const u = params.underlying.toUpperCase();
    const fromCode = classifyTradFiCode(u);
    if (fromCode) return fromCode;

    // ETF-like index proxies listed under TradFi on Toobit
    const INDEX_PROXY = new Set(['QQQ', 'SPY', 'TQQQX', 'EWJ', 'TW88']);
    if (INDEX_PROXY.has(u)) return 'index';

    if (
      params.hintedClass &&
      params.hintedClass !== 'crypto' &&
      params.hintedClass !== 'stock'
    ) {
      return params.hintedClass;
    }

    const tradfi =
      params.categories.includes('TradFi') ||
      params.isRwa ||
      params.rwaType === 'STOCK';
    if (tradfi) return 'stock';
    return 'crypto';
  }

  // ─── Futures (USDT-M) ───────────────────────────────────────────────

  private readonly defaultFuturesSymbol = 'BTC-SWAP-USDT';
  private readonly defaultContractMultiplier = 0.001;

  async getFuturesUsdt(): Promise<{
    available: number;
    balance: number;
    positionMargin: number;
    orderMargin: number;
    unrealizedPnl: number;
    raw: unknown;
  }> {
    const { status, body } = await this.signedGet('/api/v1/futures/balance');
    this.assertOk(status, body, 'futures balance');
    const rows: any[] = Array.isArray(body) ? body : body?.balances ?? [];
    const usdt = rows.find(
      (r) => String(r?.coin ?? r?.asset ?? '').toUpperCase() === 'USDT',
    );
    return {
      available: Number(usdt?.availableBalance ?? usdt?.available ?? 0) || 0,
      balance: Number(usdt?.balance ?? 0) || 0,
      positionMargin: Number(usdt?.positionMargin ?? 0) || 0,
      orderMargin: Number(usdt?.orderMargin ?? 0) || 0,
      unrealizedPnl: Number(usdt?.crossUnRealizedPnl ?? 0) || 0,
      raw: body,
    };
  }

  async getFuturesPositions(symbol = this.defaultFuturesSymbol): Promise<
    Array<{
      symbol: string;
      side: string;
      position: number;
      available: number;
      leverage: number;
      avgPrice: number;
      markPrice: number;
      positionValue: number;
      unrealizedPnL: number;
      profitRate: number;
      margin: number;
      liquidationPrice: number;
      marginType: string;
      raw: unknown;
    }>
  > {
    const params: Record<string, string | number> = {};
    if (symbol) params.symbol = symbol;
    const { status, body } = await this.signedGet(
      '/api/v1/futures/positions',
      params,
    );
    this.assertOk(status, body, 'futures positions');
    const rows: any[] = Array.isArray(body) ? body : body?.data ?? [];
    return rows
      .map((r) => ({
        symbol: String(r.symbol ?? ''),
        side: String(r.side ?? ''),
        position: Number(r.position ?? 0) || 0,
        available: Number(r.available ?? r.position ?? 0) || 0,
        leverage: Number(r.leverage ?? 1) || 1,
        avgPrice: Number(r.avgPrice ?? 0) || 0,
        markPrice: Number(r.markPrice ?? r.lastPrice ?? 0) || 0,
        positionValue: Number(r.positionValue ?? 0) || 0,
        unrealizedPnL: Number(r.unrealizedPnL ?? 0) || 0,
        profitRate: Number(r.profitRate ?? 0) || 0,
        margin: Number(r.margin ?? 0) || 0,
        liquidationPrice: Number(r.flp ?? r.liquidationPrice ?? 0) || 0,
        marginType: String(r.marginType ?? ''),
        raw: r,
      }))
      .filter((p) => Math.abs(p.position) > 0);
  }

  async getFuturesLeverage(symbol = this.defaultFuturesSymbol): Promise<{
    symbol: string;
    leverage: number;
    marginType: string;
  }> {
    const { status, body } = await this.signedGet(
      '/api/v1/futures/accountLeverage',
      { symbol },
    );
    this.assertOk(status, body, 'futures leverage');
    const rows: any[] = Array.isArray(body) ? body : [body];
    const row =
      rows.find(
        (r) =>
          String(r?.symbolId ?? r?.symbol ?? '').toUpperCase() ===
          symbol.toUpperCase(),
      ) ?? rows[0];
    return {
      symbol,
      leverage: Number(row?.leverage ?? 1) || 1,
      marginType: String(row?.marginType ?? 'CROSS'),
    };
  }

  async setFuturesLeverage(params: {
    symbol?: string;
    leverage: number;
  }): Promise<{ symbol: string; leverage: number }> {
    const symbol = (params.symbol ?? this.defaultFuturesSymbol).toUpperCase();
    const leverage = Math.max(1, Math.min(125, Math.floor(params.leverage)));
    const { status, body } = await this.signedPost('/api/v1/futures/leverage', {
      symbol,
      leverage,
    });
    this.logger.log(
      `Toobit set leverage ${symbol} ${leverage}x → HTTP ${status} ${JSON.stringify(body)}`,
    );
    if (
      !(status >= 200 && status < 300) ||
      (body?.code != null &&
        Number(body.code) !== 0 &&
        Number(body.code) !== 200)
    ) {
      throw new BadRequestException(
        `Toobit set leverage failed: ${body?.msg ?? JSON.stringify(body)}`,
      );
    }
    return {
      symbol: String(body?.symbolId ?? symbol),
      leverage: Number(body?.leverage ?? leverage) || leverage,
    };
  }

  async getMarkPrice(symbol = this.defaultFuturesSymbol): Promise<number> {
    const url = `${ToobitConfig.restBaseUrl}/quote/v1/markPrice?symbol=${encodeURIComponent(symbol)}`;
    const res = await http.get(url);
    const body = res.data;
    const row = Array.isArray(body) ? body[0] : body;
    const price = Number(
      row?.markPrice ?? row?.price ?? row?.p ?? row?.lastPrice ?? 0,
    );
    if (!(price > 0)) {
      throw new BadRequestException(
        `Toobit mark price unavailable for ${symbol}`,
      );
    }
    return price;
  }

  /** Public perpetual funding rate + next settlement time. */
  async getFundingRate(symbol = this.defaultFuturesSymbol): Promise<{
    symbol: string;
    rate: number;
    period: string;
    nextFundingTime: number | null;
  }> {
    const sym = symbol.trim().toUpperCase() || this.defaultFuturesSymbol;
    const url = `${ToobitConfig.restBaseUrl}/api/v1/futures/fundingRate?symbol=${encodeURIComponent(sym)}`;
    const res = await http.get(url);
    const body = res.data;
    const row = Array.isArray(body) ? body[0] : body;
    if (!row || res.status >= 400) {
      throw new BadRequestException(
        `Toobit funding rate unavailable for ${sym}`,
      );
    }
    const nextRaw = Number(row.nextFundingTime ?? 0);
    return {
      symbol: String(row.symbol ?? sym),
      rate: Number(row.rate ?? 0) || 0,
      period: String(row.period ?? '8H'),
      nextFundingTime:
        Number.isFinite(nextRaw) && nextRaw > 0 ? nextRaw : null,
    };
  }

  /**
   * Public futures klines (Binance-style arrays).
   * interval: 1m | 5m | 15m | 30m | 1h | 4h | 1d | …
   */
  async getKlines(params: {
    symbol?: string;
    interval: string;
    limit?: number;
    endTime?: number;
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
    const symbol = (params.symbol ?? this.defaultFuturesSymbol).toUpperCase();
    const interval = params.interval;
    const limit = Math.min(1000, Math.max(1, Number(params.limit ?? 500) || 500));
    const qs = new URLSearchParams({
      symbol,
      interval,
      limit: String(limit),
    });
    if (params.endTime != null && Number.isFinite(params.endTime)) {
      qs.set('endTime', String(Math.floor(params.endTime)));
    }
    if (params.startTime != null && Number.isFinite(params.startTime)) {
      qs.set('startTime', String(Math.floor(params.startTime)));
    }
    const url = `${ToobitConfig.restBaseUrl}/quote/v1/klines?${qs.toString()}`;
    const res = await http.get(url);
    if (!(res.status >= 200 && res.status < 300)) {
      throw new BadRequestException(
        `Toobit klines failed HTTP ${res.status}`,
      );
    }
    const raw = res.data;
    if (!Array.isArray(raw)) {
      throw new BadRequestException('Toobit klines: unexpected payload');
    }
    const bars = raw
      .map((row: unknown) => {
        if (!Array.isArray(row) || row.length < 6) return null;
        const time = Number(row[0]);
        const open = Number(row[1]);
        const high = Number(row[2]);
        const low = Number(row[3]);
        const close = Number(row[4]);
        const volume = Number(row[5]);
        if (!(time > 0) || !(close > 0)) return null;
        return { time, open, high, low, close, volume };
      })
      .filter(
        (
          b,
        ): b is {
          time: number;
          open: number;
          high: number;
          low: number;
          close: number;
          volume: number;
        } => b != null,
      )
      .sort((a, b) => a.time - b.time);
    return bars;
  }

  private async resolveUid(): Promise<number> {
    if (ToobitConfig.uid && Number.isFinite(ToobitConfig.uid)) {
      return ToobitConfig.uid;
    }
    const { status, body } = await this.signedGet('/api/v1/account');
    this.assertOk(status, body, 'account');
    const uid = Number(
      body?.userId ?? body?.uid ?? body?.accountId ?? body?.id ?? 0,
    );
    if (!(uid > 0)) {
      throw new BadRequestException(
        'Toobit UID unknown — set TOOBIT_UID in backend .env for spot↔futures transfer',
      );
    }
    return uid;
  }

  /** Transfer USDT between spot (MAIN) and USDT-M futures. */
  async transferSpotFutures(params: {
    direction: 'spot_to_futures' | 'futures_to_spot';
    amount: number;
  }): Promise<{ ok: true; direction: string; amount: number; raw: unknown }> {
    const amount = Number(params.amount);
    if (!(amount > 0)) {
      throw new BadRequestException('amount must be > 0');
    }
    const uid = await this.resolveUid();
    const fromAccountType =
      params.direction === 'spot_to_futures' ? 'MAIN' : 'FUTURES';
    const toAccountType =
      params.direction === 'spot_to_futures' ? 'FUTURES' : 'MAIN';

    const { status, body } = await this.signedPost(
      '/api/v1/subAccount/transfer',
      {
        fromUid: uid,
        toUid: uid,
        fromAccountType,
        toAccountType,
        coin: 'USDT',
        quantity: String(amount),
      },
    );
    this.logger.log(
      `Toobit transfer ${fromAccountType}→${toAccountType} ${amount} USDT → HTTP ${status} ${JSON.stringify(body)}`,
    );
    if (
      !(status >= 200 && status < 300) ||
      (body?.code != null &&
        Number(body.code) !== 0 &&
        Number(body.code) !== 200)
    ) {
      throw new BadRequestException(
        `Toobit transfer failed: ${body?.msg ?? JSON.stringify(body)}`,
      );
    }
    return { ok: true, direction: params.direction, amount, raw: body };
  }

  private assertLiveOrdersAllowed(action: string) {
    if (!ToobitConfig.liveOrdersEnabled) {
      throw new BadRequestException(
        `Toobit live orders paused (TOOBIT_LIVE_ORDERS=off) — blocked ${action}`,
      );
    }
  }

  /**
   * USDT-M futures market order.
   * marginUsdt × leverage = notional (valueQuantity).
   * side long → BUY_OPEN, short → SELL_OPEN.
   * Optional stopLoss attaches exchange-side SL on the order + position.
   */
  async placeFuturesMarketOrder(params: {
    side: 'long' | 'short';
    marginUsdt: number;
    leverage: number;
    symbol?: string;
    /** Absolute stop-loss price (exchange trading-stop). */
    stopLoss?: number | null;
  }): Promise<{
    orderId: string;
    symbol: string;
    side: string;
    leverage: number;
    marginUsdt: number;
    notionalUsdt: number;
    quantity: number;
    contractMultiplier: number;
    markPrice: number;
    avgPrice: number;
    unrealizedPnL: number;
    status: string;
    stopLossSet: boolean;
    raw: unknown;
  }> {
    this.assertLiveOrdersAllowed('futures open');
    const symbol = (params.symbol ?? this.defaultFuturesSymbol).toUpperCase();
    const marginUsdt = Number(params.marginUsdt);
    const leverage = Math.max(1, Math.min(125, Math.floor(params.leverage)));
    if (!(marginUsdt > 0)) {
      throw new BadRequestException('marginUsdt must be > 0');
    }

    await this.setFuturesLeverage({ symbol, leverage });

    const markPrice = await this.getMarkPrice(symbol);
    const notionalUsdt = marginUsdt * leverage;
    const btcQty = notionalUsdt / markPrice;
    // Prefer not undersizing: if round() would cut >10% of target notional, ceil.
    let contracts = Math.round(btcQty / this.defaultContractMultiplier);
    if (contracts < 1) contracts = 1;
    const roundNotional =
      contracts * this.defaultContractMultiplier * markPrice;
    if (roundNotional < notionalUsdt * 0.9) {
      contracts = Math.max(
        1,
        Math.ceil(btcQty / this.defaultContractMultiplier),
      );
    }
    const orderSide = params.side === 'short' ? 'SELL_OPEN' : 'BUY_OPEN';
    const wantSide = params.side === 'short' ? 'SHORT' : 'LONG';
    const clientOrderId = `at_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const sl =
      params.stopLoss != null && Number(params.stopLoss) > 0
        ? Number(params.stopLoss)
        : null;

    const orderParams: Record<string, string | number> = {
      symbol,
      side: orderSide,
      type: 'LIMIT',
      priceType: 'MARKET',
      quantity: contracts,
      valueQuantity: String(Number(notionalUsdt.toFixed(2))),
      newClientOrderId: clientOrderId,
    };
    // Attach SL on the open order itself (Toobit New Order supports stopLoss).
    if (sl != null) {
      orderParams.stopLoss = String(sl);
      orderParams.slTriggerBy = 'MARK_PRICE';
      orderParams.slOrderType = 'MARKET';
    }

    const { status, body } = await this.signedPost(
      '/api/v1/futures/order',
      orderParams,
    );

    this.logger.log(
      `Toobit futures ${orderSide} ${contracts} cts (~$${notionalUsdt.toFixed(2)} @ ${leverage}x) ${symbol}${sl != null ? ` SL=${sl}` : ''} → HTTP ${status} ${JSON.stringify(body)}`,
    );

    if (
      !(status >= 200 && status < 300) ||
      (body?.code != null &&
        Number(body.code) !== 0 &&
        Number(body.code) !== 200)
    ) {
      throw new BadRequestException(
        `Toobit futures order failed: ${body?.msg ?? JSON.stringify(body)}`,
      );
    }
    if (!body?.orderId && !body?.clientOrderId) {
      throw new BadRequestException(
        `Toobit futures order unexpected response: ${JSON.stringify(body)}`,
      );
    }

    // Wait briefly for fill so avgPrice / position size match the exchange.
    let avgPrice = Number(body?.avgPrice ?? 0) || 0;
    let filledQty = Number(body?.origQty ?? contracts) || contracts;
    let posMargin = marginUsdt;
    let unrealizedPnL = 0;
    let posNotional = notionalUsdt;
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 400));
      try {
        const positions = await this.getFuturesPositions(symbol);
        const pos = positions.find(
          (p) => p.side.toUpperCase() === wantSide && Math.abs(p.position) > 0,
        );
        if (pos) {
          avgPrice = pos.avgPrice > 0 ? pos.avgPrice : avgPrice;
          filledQty = Math.abs(pos.position);
          posMargin = pos.margin > 0 ? pos.margin : posMargin;
          unrealizedPnL = pos.unrealizedPnL;
          posNotional =
            pos.positionValue > 0
              ? pos.positionValue
              : filledQty * this.defaultContractMultiplier * (avgPrice || markPrice);
          if (avgPrice > 0) break;
        }
      } catch {
        /* retry */
      }
    }
    if (!(avgPrice > 0)) {
      avgPrice = Number(body?.price ?? 0) || markPrice;
    }
    if (!(posNotional > 0)) {
      posNotional =
        filledQty * this.defaultContractMultiplier * avgPrice;
    }

    // Ensure position-level trading-stop SL is set on Toobit (UI + exchange risk).
    let stopLossSet = false;
    if (sl != null && filledQty > 0) {
      try {
        await this.setPositionTradingStop({
          symbol,
          side: wantSide,
          stopLoss: sl,
          slSize: filledQty,
        });
        stopLossSet = true;
      } catch (err) {
        this.logger.warn(
          `Toobit trading-stop SL=${sl} failed after open: ${(err as Error).message}`,
        );
      }
    }

    return {
      orderId: String(body.orderId ?? ''),
      symbol: String(body.symbol ?? symbol),
      side: String(body.side ?? orderSide),
      leverage,
      marginUsdt: posMargin,
      notionalUsdt: posNotional,
      quantity: filledQty,
      contractMultiplier: this.defaultContractMultiplier,
      markPrice: avgPrice || markPrice,
      avgPrice,
      unrealizedPnL,
      status: String(body.status ?? ''),
      stopLossSet,
      raw: body,
    };
  }

  /**
   * Set fixed stop-loss (and optional take-profit) on an open futures position.
   * POST /api/v1/futures/position/trading-stop
   */
  async setPositionTradingStop(params: {
    symbol?: string;
    side: 'LONG' | 'SHORT' | 'long' | 'short';
    stopLoss: number;
    slSize?: number;
    takeProfit?: number | null;
    tpSize?: number;
  }): Promise<{ ok: boolean; raw: unknown }> {
    this.assertLiveOrdersAllowed('futures trading-stop');
    const symbol = (params.symbol ?? this.defaultFuturesSymbol).toUpperCase();
    const side = String(params.side).toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG';
    const stopLoss = Number(params.stopLoss);
    if (!(stopLoss > 0)) {
      throw new BadRequestException('stopLoss must be > 0');
    }

    const bodyParams: Record<string, string | number> = {
      symbol,
      side,
      stopType: 'FIXED_STOP',
      stopLoss: String(stopLoss),
      slTriggerBy: 'MARK_PRICE',
    };
    if (params.slSize != null && Number(params.slSize) > 0) {
      bodyParams.slSize = String(params.slSize);
    }
    if (params.takeProfit != null && Number(params.takeProfit) > 0) {
      bodyParams.takeProfit = String(Number(params.takeProfit));
      bodyParams.tpTriggerBy = 'MARK_PRICE';
      if (params.tpSize != null && Number(params.tpSize) > 0) {
        bodyParams.tpSize = String(params.tpSize);
      }
    }

    const { status, body } = await this.signedPost(
      '/api/v1/futures/position/trading-stop',
      bodyParams,
    );

    this.logger.log(
      `Toobit trading-stop ${side} ${symbol} SL=${stopLoss}${params.slSize != null ? ` size=${params.slSize}` : ''} → HTTP ${status} ${JSON.stringify(body)}`,
    );

    if (
      !(status >= 200 && status < 300) ||
      (body?.code != null &&
        Number(body.code) !== 0 &&
        Number(body.code) !== 200)
    ) {
      throw new BadRequestException(
        `Toobit trading-stop failed: ${body?.msg ?? JSON.stringify(body)}`,
      );
    }

    return { ok: true, raw: body };
  }

  /** Market-close an open futures position (LONG or SHORT). */
  async flashClosePosition(params: {
    symbol?: string;
    side: 'LONG' | 'SHORT' | 'long' | 'short';
  }): Promise<{ orderId: string; symbol: string; side: string; raw: unknown }> {
    this.assertLiveOrdersAllowed('futures close');
    const symbol = (params.symbol ?? this.defaultFuturesSymbol).toUpperCase();
    const side = String(params.side).toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG';
    const clientOrderId = `at_close_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const { status, body } = await this.signedPost('/api/v1/futures/flashClose', {
      symbol,
      side,
      clientOrderId,
    });

    this.logger.log(
      `Toobit flashClose ${side} ${symbol} → HTTP ${status} ${JSON.stringify(body)}`,
    );

    if (
      !(status >= 200 && status < 300) ||
      (body?.code != null &&
        Number(body.code) !== 0 &&
        Number(body.code) !== 200)
    ) {
      throw new BadRequestException(
        `Toobit flash close failed: ${body?.msg ?? JSON.stringify(body)}`,
      );
    }

    return {
      orderId: String(body?.orderId ?? ''),
      symbol,
      side,
      raw: body,
    };
  }
}
