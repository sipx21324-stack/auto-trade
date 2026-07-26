import "server-only";
import Redis from "ioredis";

const globalForRedis = globalThis as unknown as { __authRedis?: Redis };

export function getRedis(): Redis {
  if (!globalForRedis.__authRedis) {
    const url = process.env.REDIS_URL ?? "redis://127.0.0.1:6379";
    globalForRedis.__authRedis = new Redis(url, {
      maxRetriesPerRequest: 3,
      lazyConnect: false,
    });
  }
  return globalForRedis.__authRedis;
}
