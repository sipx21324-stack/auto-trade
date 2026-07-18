import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WebSocket } from 'ws';
import axios from 'axios';
import { LBankConfig } from './lbank.config';
import { Candle } from './candle.entity';

export type Ticker = {
  symbol: string;
  price: string;
  high: string;
  low: string;
  change: string;
  vol: string;
  turnover: string;
  timestamp: number;
};

export type TickMessage = {
  symbol: string;
  price: string;
  ts: number;
};

@Injectable()
export class LBankService implements OnModuleDestroy {
  private readonly logger = new Logger(LBankService.name);
  private ws: WebSocket | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private subscribers = new Set<(msg: TickMessage) => void>();
  private subscribedPairs = new Set<string>();
  // Last price seen from the live WS feed, used as a fallback when the
  // LBank REST ticker is unavailable (it frequently rate-limits / drops).
  private lastPrice = new Map<string, number>();
  private lastPriceTime = new Map<string, number>();

  constructor(
    @InjectRepository(Candle)
    private readonly candleRepo: Repository<Candle>,
  ) {}

  /** REST: fetch 24h ticker for a symbol (public endpoint). */
  async getTicker(symbol = 'btc_usdt'): Promise<Ticker> {
    // Fast path: if WS price is fresh enough (< 30s old), skip REST entirely.
    const wsPrice = this.lastPrice.get(symbol);
    const wsTime = this.lastPriceTime.get(symbol) ?? 0;
    const wsAge = Date.now() - wsTime;

    if (wsPrice != null && wsAge < 30_000) {
      this.refreshTickerAsync(symbol).catch(() => {});
      return {
        symbol,
        price: String(wsPrice),
        high: String(wsPrice),
        low: String(wsPrice),
        change: '0',
        vol: '0',
        turnover: '0',
        timestamp: Date.now(),
      };
    }

    // WS price missing or stale — try REST.
    if (wsPrice != null) {
      this.logger.warn(`WS price stale for ${symbol} (${(wsAge / 1000).toFixed(0)}s old), trying REST`);
    }
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const url = `${LBankConfig.restBaseUrl}/v2/ticker/24hr.do?symbol=${symbol}`;
        const res = await axios.get(url, { timeout: 5000 });
        const data = res.data as Array<{
          symbol: string;
          ticker: {
            low: string;
            high: string;
            change: string;
            vol: string;
            turnover: string;
            latest: string;
          };
          timestamp: number;
        }>;
        const row = data[0];
        if (!row) throw new Error(`No ticker for ${symbol}`);
        const price = Number(row.ticker.latest);
        if (Number.isFinite(price)) { this.lastPrice.set(symbol, price); this.lastPriceTime.set(symbol, Date.now()); }
        this.logger.log(`LBank REST ticker for ${symbol}: ${price}`);
        return {
          symbol: row.symbol,
          price: row.ticker.latest,
          high: row.ticker.high,
          low: row.ticker.low,
          change: row.ticker.change,
          vol: row.ticker.vol,
          turnover: row.ticker.turnover,
          timestamp: row.timestamp,
        };
      } catch (err) {
        lastErr = err;
        this.logger.warn(
          `LBank REST ticker failed for ${symbol} (attempt ${attempt + 1}/2): ${err instanceof Error ? err.message : err}`,
        );
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
    }

    // Fallback: latest 1-minute kline close (more granular than hourly).
    try {
      const bars = await this.getKlines(symbol, '1', 1);
      const last = bars[bars.length - 1];
      if (last) {
        const price = last.close;
        this.lastPrice.set(symbol, price);
        this.lastPriceTime.set(symbol, Date.now());
        this.logger.log(`Ticker fallback: using 1m kline close for ${symbol}: ${price}`);
        return {
          symbol,
          price: String(price),
          high: String(price),
          low: String(price),
          change: '0',
          vol: '0',
          turnover: '0',
          timestamp: Date.now(),
        };
      }
    } catch {
      /* fall through */
    }

    // Absolute last resort: return a dummy price so the API never 500s.
    this.logger.error(`All ticker methods failed for ${symbol}, returning stale price`);
    const fallbackPrice = wsPrice ?? 0;
    return {
      symbol,
      price: String(fallbackPrice),
      high: String(fallbackPrice),
      low: String(fallbackPrice),
      change: '0',
      vol: '0',
      turnover: '0',
      timestamp: Date.now(),
    };
  }

  /** Background refresh — updates REST ticker data without blocking the caller. */
  private async refreshTickerAsync(symbol: string): Promise<void> {
    try {
      const url = `${LBankConfig.restBaseUrl}/v2/ticker/24hr.do?symbol=${symbol}`;
      const res = await axios.get(url, { timeout: 5000 });
      const data = res.data as Array<{
        symbol: string;
        ticker: { low: string; high: string; change: string; vol: string; turnover: string; latest: string };
        timestamp: number;
      }>;
      const row = data[0];
      if (row) {
        const price = Number(row.ticker.latest);
        if (Number.isFinite(price)) { this.lastPrice.set(symbol, price); this.lastPriceTime.set(symbol, Date.now()); }
      }
    } catch {
      // Silent — we already returned a valid price from WS.
    }
  }

  /** Maps a TradingView resolution to an LBank kline type. */
  private toLBankType(resolution: string): string {
    const map: Record<string, string> = {
      '1': 'minute1',
      '3': 'minute3',
      '5': 'minute5',
      '15': 'minute15',
      '30': 'minute30',
      '60': 'hour1',
      '120': 'hour2',
      '240': 'hour4',
      '360': 'hour6',
      '720': 'hour12',
      '1D': 'day1',
      '1W': 'week1',
      '1M': 'month1',
    };
    return map[resolution] ?? 'minute1';
  }

  /** Seconds per bar for a given TradingView resolution. */
  private secondsPerResolution(resolution: string): number {
    const map: Record<string, number> = {
      '1': 60,
      '3': 180,
      '5': 300,
      '15': 900,
      '30': 1800,
      '60': 3600,
      '120': 7200,
      '240': 14400,
      '360': 21600,
      '720': 43200,
      '1D': 86400,
      '1W': 604800,
      '1M': 2592000,
    };
    return map[resolution] ?? 60;
  }

  /** REST: fetch historical OHLCV candles (TradingView bar format).
   *  Reads from the database cache first; back-fills any missing window from
   *  LBank and persists the result so subsequent requests are instant. */
  async getKlines(
    symbol = 'btc_usdt',
    resolution = '60',
    size = 200,
    to?: number,
  ): Promise<Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>> {
    const interval = this.toLBankType(resolution);
    const now = Math.floor(Date.now() / 1000);
    const end = Math.floor(to ?? now);
    // LBank treats `time` as the START of the window and returns `size`
    // candles *after* it. To cover the [from, to] range we request from
    // `from` (= end - size*barSeconds); the DB/frontend then trims to `to`.
    const barSec = this.secondsPerResolution(resolution);
    const from = end - size * barSec;

    // 1) Try the DB cache for the requested window.
    const cached = await this.candleRepo
      .createQueryBuilder('c')
      .where('c.symbol = :symbol AND c.interval = :interval', { symbol, interval })
      .andWhere('c.time <= :end AND c.time >= :from', { end, from })
      .orderBy('c.time', 'ASC')
      .getMany();

    // Trust the cache only when it already covers (almost) the whole window.
    // Otherwise back-fill from LBank so a half-populated cache doesn't stick.
    const needFromLBank = cached.length < Math.max(1, Math.floor(size * 0.9));
    if (!needFromLBank) {
      this.logger.log(`klines cache hit ${symbol}/${interval}: ${cached.length} bars`);
      return cached.map((c) => this.toBar(c));
    }

    // 2) Cache miss / insufficient — fetch from LBank (and persist).
    this.logger.log(`klines fetch ${symbol}/${interval} from LBank`);
    // Clear any partial cache so we don't keep serving stale/incomplete data.
    await this.clearStaleCache(symbol, interval);
    const time = from;
    const url = `${LBankConfig.restBaseUrl}/v2/kline.do?symbol=${symbol}&size=${size}&type=${interval}&time=${time}`;
    const res = await axios.get(url, { timeout: 8000 });
    const payload = res.data as
      | Array<[number, string, string, string, string, string]>
      | { result?: string; error_code?: number | string; data?: unknown };
    let rows: Array<[number, string, string, string, string, string]>;
    if (Array.isArray(payload)) {
      rows = payload;
    } else if (payload && Array.isArray((payload as { data?: unknown }).data)) {
      rows = (payload as { data: Array<[number, string, string, string, string, string]> }).data;
    } else {
      const code = (payload as { error_code?: number | string })?.error_code;
      // If we still have cached data, serve that instead of throwing.
      if (cached.length) return cached.map((c) => this.toBar(c));
      throw new Error(`No klines for ${symbol}${code ? ` (error_code ${code})` : ''}`);
    }
    if (!rows.length) {
      if (cached.length) return cached.map((c) => this.toBar(c));
      throw new Error(`No klines for ${symbol}`);
    }

    const bars = rows
      .map(([ts, open, high, low, close, volume]) => ({
        symbol,
        interval,
        time: ts,
        open: parseFloat(open),
        high: parseFloat(high),
        low: parseFloat(low),
        close: parseFloat(close),
        volume: parseFloat(volume),
      }))
      .sort((a, b) => a.time - b.time);

    // 3) Upsert into DB for next time (ignore duplicates).
    await this.candleRepo
      .createQueryBuilder()
      .insert()
      .into(Candle)
      .values(bars)
      .orIgnore()
      .execute();

    // Return TradingView bars (time in ms).
    return bars.map(({ symbol: _s, interval: _i, time, ...rest }) => ({
      time: Number(time) * 1000,
      ...rest,
    }));
  }

  /** Minimum cached bars required before we trust the DB cache alone. */
  private dbCacheThreshold(_resolution: string): number {
    return 1;
  }

  private clearStaleCache(symbol: string, interval: string) {
    // Best-effort: drop old/incomplete cache for this pair+interval.
    this.candleRepo
      .createQueryBuilder()
      .delete()
      .from(Candle)
      .where('symbol = :symbol AND interval = :interval', { symbol, interval })
      .execute()
      .catch(() => undefined);
  }

  private toBar(c: Candle) {
    return {
      time: Number(c.time) * 1000,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    };
  }

  /** Subscribe a callback to live tick messages for a symbol. */
  subscribeTick(symbol: string, cb: (msg: TickMessage) => void): () => void {
    this.subscribers.add(cb);
    if (!this.subscribedPairs.has(symbol)) {
      this.subscribedPairs.add(symbol);
      this.ensureConnection();
      this.sendSubscribe(symbol);
    }
    // unsubscribe handler
    return () => {
      this.subscribers.delete(cb);
    };
  }

  private ensureConnection() {
    const rs = this.ws?.readyState;
    if (rs === WebSocket.OPEN || rs === WebSocket.CONNECTING) {
      // Even if OPEN, check if ticks are flowing
      const lastTick = Array.from(this.lastPriceTime.values())[0] ?? 0;
      const tickAge = Date.now() - lastTick;
      if (tickAge > 60_000 && rs === WebSocket.OPEN) {
        this.logger.warn(`WS open but no tick for ${(tickAge / 1000).toFixed(0)}s, forcing reconnect`);
        this.ws?.close();
        return;
      }
      return;
    }
    this.connect();
  }

  private connect() {
    this.logger.log(`Connecting to LBank WS ${LBankConfig.wsUrl}`);
    const ws = new WebSocket(LBankConfig.wsUrl);
    this.ws = ws;

    ws.on('open', () => {
      this.logger.log('LBank WS connected');
      // reconnect-subscribe any pairs we already track
      for (const pair of this.subscribedPairs) this.sendSubscribe(pair);
      this.startPing();
    });

    ws.on('message', (raw) => this.handleMessage(raw.toString()));

    ws.on('close', () => {
      this.logger.warn('LBank WS closed, scheduling reconnect');
      this.stopPing();
      this.scheduleReconnect();
    });

    ws.on('error', (err) => {
      this.logger.error(`LBank WS error: ${err.message}`);
    });
  }

  private handleMessage(raw: string) {
    // Heartbeat: server sends {ping: <value>}, respond with {pong: <value>}
    if (raw.includes('"ping"')) {
      try {
        const { ping } = JSON.parse(raw);
        this.ws?.send(JSON.stringify({ pong: ping, action: 'pong' }));
      } catch {
        /* ignore */
      }
      return;
    }

    try {
      const msg = JSON.parse(raw);
      // LBank tick push shape: { action:"tick", pair, data:{ ticker:{...}, ts } }
      if (msg?.action === 'tick' && msg?.pair) {
        const pair: string = msg.pair;
        const ticker = msg.data?.ticker ?? {};
        const tickPrice = Number(ticker.latest ?? ticker.close ?? 0);
        if (tickPrice > 0) {
          const oldPrice = this.lastPrice.get(pair);
          this.lastPrice.set(pair, tickPrice);
          this.lastPriceTime.set(pair, Date.now());
          if (oldPrice !== tickPrice) {
            this.logger.debug(`WS tick ${pair}: ${oldPrice} → ${tickPrice}`);
          }
          for (const cb of this.subscribers) cb({
            symbol: pair,
            price: String(tickPrice),
            ts: msg.data?.ts ?? Date.now(),
          });
        }
      }
    } catch {
      /* non-JSON or unrelated message */
    }
  }

  private sendSubscribe(symbol: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({ action: 'subscribe', subscribe: 'tick', pair: symbol }),
      );
    }
  }

  private startPing() {
    this.stopPing();
    // LBank expects client pong within 1 min; send a ping periodically.
    this.pingTimer = setInterval(() => {
      this.ws?.send(JSON.stringify({ ping: Date.now() }));
    }, 30_000);
  }

  private stopPing() {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 5_000);
  }

  /**
   * Place a market order on LBank.
   * Returns null if trading is disabled or the order fails.
   */
  async placeMarketOrder(
    symbol: string,
    side: 'buy' | 'sell',
    amount: number,
  ): Promise<{ orderId: string; price: string; amount: string } | null> {
    if (!LBankConfig.tradingEnabled) {
      this.logger.warn(`LBank trading is DISABLED — skipping ${side} order for ${symbol}`);
      return null;
    }

    try {
      const timestamp = Date.now();
      const params: Record<string, string | number> = {
        symbol,
        side,
        type: 'market',
        amount: String(amount),
      };

      // LBank v2 signed request
      const paramStr = Object.keys(params)
        .sort()
        .map((k) => `${k}=${params[k]}`)
        .join('&');

      const crypto = await import('crypto');
      const sign = crypto
        .createHmac('md5', LBankConfig.secretKey)
        .update(paramStr)
        .digest('hex');

      const url = `${LBankConfig.restBaseUrl}/v2/supplement/create_order.do`;
      const formData = new URLSearchParams();
      formData.append('symbol', symbol);
      formData.append('side', side);
      formData.append('type', 'market');
      formData.append('amount', String(amount));
      formData.append('api_key', LBankConfig.apiKey);
      formData.append('timestamp', String(timestamp));
      formData.append('sign', sign);

      const res = await axios.post(url, formData.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 10000,
      });

      const data = res.data as { result?: string; data?: { order_id?: string; price?: string; amount?: string }; error_code?: string };
      if (data.result === 'success' && data.data) {
        this.logger.log(`LBank order placed: ${side} ${amount} ${symbol} → orderId=${data.data.order_id}`);
        return {
          orderId: data.data.order_id ?? '',
          price: data.data.price ?? '0',
          amount: data.data.amount ?? String(amount),
        };
      }

      this.logger.error(`LBank order failed: ${JSON.stringify(data)}`);
      return null;
    } catch (err) {
      this.logger.error(`LBank order error: ${err instanceof Error ? err.message : err}`);
      return null;
    }
  }

  onModuleDestroy() {
    this.stopPing();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.ws?.close();
  }
}
