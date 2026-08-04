import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

export interface ProfitPoint {
  pnl: number;
  price: number;
  time: string;
}

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;
  private readonly PREFIX = 'autotrade:profit';
  private readonly TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

  constructor() {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    this.client = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      retryStrategy(times) {
        return Math.min(times * 500, 5000);
      },
    });

    this.client.on('connect', () => this.logger.log('Redis connected'));
    this.client.on('error', (err) => this.logger.error(`Redis error: ${err.message}`));
  }

  onModuleDestroy() {
    this.client.disconnect();
  }

  /** Key: autotrade:profit:{signalId} */
  private key(signalId: number): string {
    return `${this.PREFIX}:${signalId}`;
  }

  /** Generic get for alarm dedup keys. */
  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  /** Generic set with optional TTL (seconds). */
  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds) {
      await this.client.set(key, value, 'EX', ttlSeconds);
    } else {
      await this.client.set(key, value);
    }
  }

  /** SET if Not eXists — returns true when the lock was acquired. */
  async setNx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    const result = await this.client.set(key, value, 'EX', ttlSeconds, 'NX');
    return result === 'OK';
  }

  /** Release lock only if we still own it (compare-and-del). */
  async releaseLock(key: string, token: string): Promise<boolean> {
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end`;
    const result = await this.client.eval(script, 1, key, token);
    return Number(result) === 1;
  }

  /** Refresh TTL only if we still own the lock. */
  async renewLock(
    key: string,
    token: string,
    ttlSeconds: number,
  ): Promise<boolean> {
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("expire", KEYS[1], ARGV[2])
      else
        return 0
      end`;
    const result = await this.client.eval(
      script,
      1,
      key,
      token,
      String(ttlSeconds),
    );
    return Number(result) === 1;
  }

  /** Generic delete. */
  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  /** Append a profit point to a signal's live sequence in Redis. */
  async appendProfitPoint(signalId: number, point: ProfitPoint): Promise<void> {
    const k = this.key(signalId);
    await this.client.rpush(k, JSON.stringify(point));
    await this.client.expire(k, this.TTL_SECONDS);
  }

  /** Get the full profit sequence for a signal from Redis. */
  async getProfitSequence(signalId: number): Promise<ProfitPoint[]> {
    const k = this.key(signalId);
    const len = await this.client.llen(k);
    if (len === 0) return [];

    const items = await this.client.lrange(k, 0, -1);
    return items.map((item) => JSON.parse(item) as ProfitPoint);
  }

  /** Get profit sequences for multiple signals at once. */
  async getProfitSequences(signalIds: number[]): Promise<Map<number, ProfitPoint[]>> {
    const map = new Map<number, ProfitPoint[]>();

    if (signalIds.length === 0) return map;

    const pipeline = this.client.pipeline();
    for (const id of signalIds) {
      pipeline.lrange(this.key(id), 0, -1);
    }

    const results = await pipeline.exec();
    if (!results) return map;

    for (let i = 0; i < signalIds.length; i++) {
      const [err, items] = results[i];
      if (!err && items && Array.isArray(items)) {
        map.set(
          signalIds[i],
          (items as string[]).map((item) => JSON.parse(item) as ProfitPoint),
        );
      }
    }

    return map;
  }

  /** Delete a signal's profit sequence from Redis (after flushing to Postgres). */
  async deleteProfitSequence(signalId: number): Promise<void> {
    await this.client.del(this.key(signalId));
  }

  /** Check if Redis is available. */
  async isHealthy(): Promise<boolean> {
    try {
      const pong = await this.client.ping();
      return pong === 'PONG';
    } catch {
      return false;
    }
  }

  // ─── Market data (live ticks) ─────────────────────────────────────────

  private tickKey(symbol: string) {
    return `mkt:tick:${String(symbol).toUpperCase()}`;
  }

  /** Upsert live ticker/mark snapshot (TTL 2m). Written by WS gateway / polls. */
  async setMarketTick(
    symbol: string,
    snap: Partial<MarketTickSnapshot> & { ts?: number },
  ): Promise<void> {
    const sym = String(symbol).toUpperCase();
    if (!sym) return;
    try {
      const prev = await this.getMarketTick(sym);
      const merged: MarketTickSnapshot = {
        symbol: sym,
        last: Number(snap.last ?? prev?.last ?? 0) || 0,
        mark: Number(snap.mark ?? prev?.mark ?? snap.last ?? prev?.last ?? 0) || 0,
        bid: snap.bid ?? prev?.bid,
        ask: snap.ask ?? prev?.ask,
        high: snap.high ?? prev?.high,
        low: snap.low ?? prev?.low,
        change24hPct: snap.change24hPct ?? prev?.change24hPct,
        volumeQuote: snap.volumeQuote ?? prev?.volumeQuote,
        venue: snap.venue ?? prev?.venue,
        ts: snap.ts ?? Date.now(),
      };
      await this.client.set(
        this.tickKey(sym),
        JSON.stringify(merged),
        'EX',
        120,
      );
      // Lightweight pub for multi-instance consumers
      void this.client.publish(
        'mkt:tick',
        JSON.stringify({ symbol: sym, ts: merged.ts }),
      );
    } catch (e) {
      this.logger.debug(`setMarketTick ${sym}: ${(e as Error).message}`);
    }
  }

  async getMarketTick(symbol: string): Promise<MarketTickSnapshot | null> {
    try {
      const raw = await this.client.get(this.tickKey(symbol));
      if (!raw) return null;
      return JSON.parse(raw) as MarketTickSnapshot;
    } catch {
      return null;
    }
  }

  /** Write the same snap under several alias symbols (display + exchange). */
  async setMarketTickAliases(
    aliases: string[],
    snap: Partial<MarketTickSnapshot> & { ts?: number },
  ): Promise<void> {
    const unique = [
      ...new Set(aliases.map((s) => String(s).toUpperCase()).filter(Boolean)),
    ];
    await Promise.all(unique.map((s) => this.setMarketTick(s, snap)));
  }

  // ─── Recent trades tape (not full history — last N prints) ───────────

  private tradesKey(symbol: string) {
    return `mkt:trades:${String(symbol).toUpperCase()}`;
  }

  async pushMarketTrade(
    symbol: string,
    trade: MarketTradeTapeItem,
  ): Promise<void> {
    const sym = String(symbol).toUpperCase();
    if (!sym || !(trade.price > 0)) return;
    try {
      const key = this.tradesKey(sym);
      await this.client.lpush(key, JSON.stringify(trade));
      await this.client.ltrim(key, 0, 79);
      await this.client.expire(key, 300);
    } catch (e) {
      this.logger.debug(`pushMarketTrade ${sym}: ${(e as Error).message}`);
    }
  }

  async setMarketTradesSnapshot(
    symbol: string,
    trades: MarketTradeTapeItem[],
  ): Promise<void> {
    const sym = String(symbol).toUpperCase();
    if (!sym) return;
    try {
      const key = this.tradesKey(sym);
      const pipe = this.client.pipeline();
      pipe.del(key);
      for (const t of trades.slice(0, 80)) {
        pipe.rpush(key, JSON.stringify(t));
      }
      pipe.expire(key, 300);
      await pipe.exec();
    } catch (e) {
      this.logger.debug(
        `setMarketTradesSnapshot ${sym}: ${(e as Error).message}`,
      );
    }
  }

  async getMarketTrades(symbol: string): Promise<MarketTradeTapeItem[]> {
    try {
      const raw = await this.client.lrange(this.tradesKey(symbol), 0, 49);
      return raw
        .map((item) => {
          try {
            return JSON.parse(item) as MarketTradeTapeItem;
          } catch {
            return null;
          }
        })
        .filter((t): t is MarketTradeTapeItem => !!t && t.price > 0);
    } catch {
      return [];
    }
  }

  // ─── Klines short cache (desk chart — avoids BingX rate limits) ────────

  private klinesKey(symbol: string, interval: string, limit: number) {
    return `mkt:klines:${String(symbol).toUpperCase()}:${interval}:${limit}`;
  }

  async getCachedKlines(
    symbol: string,
    interval: string,
    limit: number,
  ): Promise<MarketKlineBar[] | null> {
    try {
      const raw = await this.client.get(
        this.klinesKey(symbol, interval, limit),
      );
      if (!raw) return null;
      const parsed = JSON.parse(raw) as MarketKlineBar[];
      return Array.isArray(parsed) && parsed.length ? parsed : null;
    } catch {
      return null;
    }
  }

  async setCachedKlines(
    symbol: string,
    interval: string,
    limit: number,
    bars: MarketKlineBar[],
    ttlSeconds = 45,
  ): Promise<void> {
    if (!bars.length) return;
    try {
      await this.client.set(
        this.klinesKey(symbol, interval, limit),
        JSON.stringify(bars),
        'EX',
        Math.max(15, ttlSeconds),
      );
    } catch (e) {
      this.logger.debug(
        `setCachedKlines ${symbol}: ${(e as Error).message}`,
      );
    }
  }
}

export type MarketTickSnapshot = {
  symbol: string;
  last: number;
  mark: number;
  bid?: number;
  ask?: number;
  high?: number;
  low?: number;
  change24hPct?: number;
  volumeQuote?: number;
  venue?: string;
  ts: number;
};

export type MarketTradeTapeItem = {
  price: number;
  qty: number;
  time: number;
  isBuyerMaker: boolean;
  side: 'buy' | 'sell';
  id?: string;
};

export type MarketKlineBar = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
