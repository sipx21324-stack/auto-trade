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
  private healthTimer: NodeJS.Timeout | null = null;
  private connectStartedAt = 0;
  private wsUrlIndex = 0;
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
        const row = await this.fetchRestTickerRow(symbol);
        if (!row) throw new Error(`No ticker for ${symbol}`);
        const price = Number(row.ticker.latest);
        if (Number.isFinite(price)) {
          this.lastPrice.set(symbol, price);
          this.lastPriceTime.set(symbol, Date.now());
        }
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
    this.logger.error(
      `All ticker methods failed for ${symbol}, returning stale price${lastErr ? `: ${lastErr instanceof Error ? lastErr.message : lastErr}` : ''}`,
    );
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

  /**
   * LBank wraps the ticker array in `{ data: [...] }`. Older responses were a
   * bare array — accept both so parsing never silently returns undefined.
   */
  private async fetchRestTickerRow(symbol: string): Promise<{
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
  } | null> {
    const url = `${LBankConfig.restBaseUrl}/v2/ticker/24hr.do?symbol=${symbol}`;
    const res = await axios.get(url, { timeout: 5000 });
    const body = res.data as
      | { data?: Array<any> }
      | Array<any>
      | null
      | undefined;
    const rows = Array.isArray(body) ? body : body?.data;
    return rows?.[0] ?? null;
  }

  /** Background refresh — updates REST ticker data without blocking the caller. */
  private async refreshTickerAsync(symbol: string): Promise<void> {
    try {
      const row = await this.fetchRestTickerRow(symbol);
      if (row) {
        const price = Number(row.ticker.latest);
        if (Number.isFinite(price)) {
          this.lastPrice.set(symbol, price);
          this.lastPriceTime.set(symbol, Date.now());
        }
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
   *  Uses DB cache for history, but ALWAYS refreshes the tip from LBank so
   *  the forming + last-closed bars stay live (critical for HA signals). */
  async getKlines(
    symbol = 'btc_usdt',
    resolution = '60',
    size = 200,
    to?: number,
  ): Promise<Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>> {
    const interval = this.toLBankType(resolution);
    const now = Math.floor(Date.now() / 1000);
    const end = Math.floor(to ?? now);
    const barSec = this.secondsPerResolution(resolution);
    const from = end - size * barSec;

    // 1) Read whatever we already have in cache for this window.
    const cached = await this.candleRepo
      .createQueryBuilder('c')
      .where('c.symbol = :symbol AND c.interval = :interval', { symbol, interval })
      .andWhere('c.time <= :end AND c.time >= :from', { end, from })
      .orderBy('c.time', 'ASC')
      .getMany();

    const newestCachedSec = cached.length
      ? Number(cached[cached.length - 1].time)
      : 0;
    // Current bar open (seconds). If cache tip is older than this, we're stale.
    const currentBarOpen = Math.floor(end / barSec) * barSec;
    const tipStale = newestCachedSec < currentBarOpen;
    const thinCache = cached.length < Math.max(1, Math.floor(size * 0.9));

    // Always refresh from LBank when cache is thin OR tip is behind the live bar.
    // Forming-candle OHLC also changes continuously — upsert overwrites it.
    if (thinCache || tipStale || cached.length === 0) {
      this.logger.log(
        `klines fetch ${symbol}/${interval} from LBank (thin=${thinCache} tipStale=${tipStale})`,
      );
      try {
        await this.fetchAndUpsertKlines(symbol, interval, size, from);
      } catch (err) {
        if (cached.length) {
          this.logger.warn(
            `klines fetch failed, serving stale cache: ${err instanceof Error ? err.message : err}`,
          );
          return cached.map((c) => this.toBar(c));
        }
        throw err;
      }
    } else {
      // Cache looks complete — still refresh the last few bars so forming OHLC
      // and the just-closed bar aren't frozen at first-seen values (orIgnore bug).
      const tipFrom = currentBarOpen - barSec * 5;
      try {
        await this.fetchAndUpsertKlines(symbol, interval, 8, tipFrom);
        this.logger.debug(`klines tip refresh ${symbol}/${interval}`);
      } catch {
        /* keep cache */
      }
    }

    const fresh = await this.candleRepo
      .createQueryBuilder('c')
      .where('c.symbol = :symbol AND c.interval = :interval', { symbol, interval })
      .andWhere('c.time <= :end AND c.time >= :from', { end, from })
      .orderBy('c.time', 'ASC')
      .getMany();

    return fresh.map((c) => this.toBar(c));
  }

  /** Fetch a window from LBank and upsert OHLC (updates forming bar in place). */
  private async fetchAndUpsertKlines(
    symbol: string,
    interval: string,
    size: number,
    timeFromSec: number,
  ): Promise<void> {
    const url = `${LBankConfig.restBaseUrl}/v2/kline.do?symbol=${symbol}&size=${size}&type=${interval}&time=${timeFromSec}`;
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
      throw new Error(`No klines for ${symbol}${code ? ` (error_code ${code})` : ''}`);
    }
    if (!rows.length) throw new Error(`No klines for ${symbol}`);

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

    await this.candleRepo
      .createQueryBuilder()
      .insert()
      .into(Candle)
      .values(bars)
      .orUpdate(
        ['open', 'high', 'low', 'close', 'volume'],
        ['symbol', 'interval', 'time'],
      )
      .execute();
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
    // Start periodic health check if not already running
    if (!this.healthTimer) {
      this.healthTimer = setInterval(() => this.ensureConnection(), 10_000);
    }
    // unsubscribe handler
    return () => {
      this.subscribers.delete(cb);
      if (this.subscribers.size === 0 && this.healthTimer) {
        clearInterval(this.healthTimer);
        this.healthTimer = null;
      }
    };
  }

  private ensureConnection() {
    const rs = this.ws?.readyState;
    const stateName =
      rs === WebSocket.OPEN
        ? 'OPEN'
        : rs === WebSocket.CONNECTING
          ? 'CONNECTING'
          : rs === WebSocket.CLOSING
            ? 'CLOSING'
            : rs === WebSocket.CLOSED
              ? 'CLOSED'
              : 'NO_SOCKET';
    const lastTick = Array.from(this.lastPriceTime.values())[0] ?? 0;
    const tickAge = Date.now() - lastTick;

    if (rs === WebSocket.CONNECTING) {
      const connectingFor = Date.now() - this.connectStartedAt;
      // A hung handshake used to be treated as "healthy" forever, freezing ticks.
      if (connectingFor > 10_000) {
        this.logger.warn(
          `[WS] stuck CONNECTING for ${(connectingFor / 1000).toFixed(0)}s — forcing reconnect`,
        );
        this.forceReconnect();
        return;
      }
      this.logger.debug(
        `[WS] connecting: elapsed=${(connectingFor / 1000).toFixed(0)}s, lastTick=${(tickAge / 1000).toFixed(0)}s ago`,
      );
      return;
    }

    if (rs === WebSocket.OPEN) {
      if (tickAge > 15_000) {
        this.logger.warn(
          `[WS] state=${stateName} but no tick for ${(tickAge / 1000).toFixed(0)}s — forcing reconnect`,
        );
        this.forceReconnect();
        return;
      }
      this.logger.debug(
        `[WS] healthy: state=${stateName}, lastTick=${(tickAge / 1000).toFixed(0)}s ago`,
      );
      return;
    }

    this.logger.warn(
      `[WS] state=${stateName}, lastTick=${(tickAge / 1000).toFixed(0)}s ago — connecting`,
    );
    this.connect();
  }

  private forceReconnect() {
    this.stopPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.teardownSocket();
    // Rotate endpoint after a hung/failed socket so we don't hammer a dead host.
    const urls = LBankConfig.wsUrls;
    this.wsUrlIndex = (this.wsUrlIndex + 1) % urls.length;
    this.connect();
  }

  private teardownSocket() {
    if (!this.ws) return;
    const socket = this.ws;
    this.ws = null;
    try {
      socket.removeAllListeners();
      // `terminate()` on a CONNECTING socket emits an 'error' — swallow it so
      // the Nest process doesn't crash with an unhandled 'error' event.
      socket.on('error', () => undefined);
      if (
        socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING
      ) {
        socket.terminate();
      }
    } catch {
      /* ignore */
    }
  }

  private connect() {
    this.teardownSocket();
    this.stopPing();
    const urls = LBankConfig.wsUrls;
    const url = urls[this.wsUrlIndex] ?? LBankConfig.wsUrl;
    this.logger.log(`[WS] Connecting to ${url}`);
    const ws = new WebSocket(url);
    this.ws = ws;
    this.connectStartedAt = Date.now();

    ws.on('open', () => {
      if (this.ws !== ws) return;
      this.logger.log(
        `[WS] Connected (readyState=${ws.readyState}), subscribing to ${[...this.subscribedPairs].join(', ')}`,
      );
      // reconnect-subscribe any pairs we already track
      for (const pair of this.subscribedPairs) this.sendSubscribe(pair);
      this.startPing();
    });

    ws.on('message', (raw) => {
      if (this.ws !== ws) return;
      this.handleMessage(raw.toString());
    });

    ws.on('close', (code, reason) => {
      if (this.ws !== ws) return;
      this.logger.warn(
        `[WS] Closed code=${code} reason=${reason?.toString() ?? 'none'}`,
      );
      this.stopPing();
      this.ws = null;
      this.scheduleReconnect();
    });

    ws.on('error', (err) => {
      this.logger.error(`[WS] Error: ${err.message}`);
    });

    ws.on('unexpected-response', (_req, res) => {
      this.logger.error(`[WS] Unexpected HTTP response: ${res.statusCode}`);
    });
  }

  private handleMessage(raw: string) {
    // Heartbeat: server sends {ping: <value>}, respond with {pong: <value>}
    if (raw.includes('"ping"')) {
      try {
        const { ping } = JSON.parse(raw);
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ pong: ping, action: 'pong' }));
        }
      } catch {
        /* ignore */
      }
      return;
    }

    try {
      const msg = JSON.parse(raw);

      // LBank V2 format: { SERVER:"V2", tick:{ latest, high, low, vol, ... } }
      // Note: V2 doesn't include pair — assume the first subscribed pair.
      const v2Tick = msg?.tick;
      if (v2Tick && typeof v2Tick.latest !== 'undefined') {
        const pair = [...this.subscribedPairs][0] ?? 'btc_usdt';
        const tickPrice = Number(v2Tick.latest);
        if (tickPrice > 0) {
          const oldPrice = this.lastPrice.get(pair);
          this.lastPrice.set(pair, tickPrice);
          this.lastPriceTime.set(pair, Date.now());
          this.logger.log(`[WS] TICK ${pair}: ${oldPrice} → ${tickPrice}`);
          for (const cb of this.subscribers) cb({
            symbol: pair,
            price: String(tickPrice),
            ts: Date.now(),
          });
        }
        return;
      }

      // Legacy V1 format: { action:"tick", pair, data:{ ticker:{...}, ts } }
      if (msg?.action === 'tick' && msg?.pair) {
        const pair: string = msg.pair;
        const ticker = msg.data?.ticker ?? {};
        const tickPrice = Number(ticker.latest ?? ticker.close ?? 0);
        if (tickPrice > 0) {
          const oldPrice = this.lastPrice.get(pair);
          this.lastPrice.set(pair, tickPrice);
          this.lastPriceTime.set(pair, Date.now());
          this.logger.log(`[WS] TICK ${pair}: ${oldPrice} → ${tickPrice}`);
          for (const cb of this.subscribers) cb({
            symbol: pair,
            price: String(tickPrice),
            ts: msg.data?.ts ?? Date.now(),
          });
        }
        return;
      }

      // Subscription confirmations or other control messages
      this.logger.debug(`[WS] other: ${raw.substring(0, 150)}`);
    } catch {
      this.logger.warn(`[WS] non-JSON: ${raw.substring(0, 150)}`);
    }
  }

  private sendSubscribe(symbol: string) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      const msg = JSON.stringify({ action: 'subscribe', subscribe: 'tick', pair: symbol });
      this.logger.log(`[WS] Sending subscribe: ${msg}`);
      this.ws.send(msg);
    } else {
      this.logger.warn(`[WS] Cannot subscribe to ${symbol}: readyState=${this.ws?.readyState}`);
    }
  }

  private startPing() {
    this.stopPing();
    // LBank expects client pong within 1 min; send a ping periodically.
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ ping: Date.now() }));
      }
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

  /** Diagnostic info for the WS connection and price state. */
  getWsDiagnostics() {
    const rs = this.ws?.readyState;
    const stateName = rs === WebSocket.OPEN ? 'OPEN' : rs === WebSocket.CONNECTING ? 'CONNECTING' : rs === WebSocket.CLOSING ? 'CLOSING' : rs === WebSocket.CLOSED ? 'CLOSED' : 'NO_SOCKET';
    const now = Date.now();
    const prices: Record<string, { price: number; ageSec: number }> = {};
    for (const [symbol, price] of this.lastPrice) {
      const time = this.lastPriceTime.get(symbol) ?? 0;
      prices[symbol] = { price, ageSec: Math.round((now - time) / 1000) };
    }
    return {
      wsState: stateName,
      subscribedPairs: [...this.subscribedPairs],
      subscribers: this.subscribers.size,
      prices,
    };
  }

  onModuleDestroy() {
    this.stopPing();
    if (this.healthTimer) clearInterval(this.healthTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.teardownSocket();
  }
}
