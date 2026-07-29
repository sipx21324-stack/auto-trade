import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import axios, { type AxiosInstance } from 'axios';
import * as crypto from 'crypto';
import { ToobitConfig } from './toobit.config';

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
    const { status, body } = await this.signedGet('/api/v1/account');
    this.assertOk(status, body, 'account');
    const rows: any[] = Array.isArray(body?.balances) ? body.balances : [];
    const usdt = rows.find(
      (r) => String(r?.coin ?? r?.asset ?? '').toUpperCase() === 'USDT',
    );
    return {
      usable: Number(usdt?.free ?? 0) || 0,
      total: Number(usdt?.total ?? usdt?.free ?? 0) || 0,
      raw: body,
    };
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
   * Spot market order on BTCUSDT.
   * BUY  → quantity = quote USDT to spend
   * SELL → quantity = base BTC amount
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
    raw: unknown;
  }> {
    const symbol = (params.symbol ?? 'BTCUSDT').toUpperCase();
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

    if (!(status >= 200 && status < 300) || body?.code != null && Number(body.code) !== 0) {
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
      raw: body,
    };
  }

  /** Public: USDT chain list from exchangeInfo (for diagnostics). */
  async getUsdtChains(): Promise<Array<{ chainType: string; allowDeposit: boolean }>> {
    const res = await http.get(`${ToobitConfig.restBaseUrl}/api/v1/exchangeInfo`);
    const coins = res.data?.coins ?? [];
    const usdt = coins.find(
      (c: any) => String(c?.coinId ?? c?.coinName ?? '').toUpperCase() === 'USDT',
    );
    return (usdt?.chainTypes ?? []).map((c: any) => ({
      chainType: String(c.chainType),
      allowDeposit: Boolean(c.allowDeposit),
    }));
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
