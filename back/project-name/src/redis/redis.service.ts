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
}
