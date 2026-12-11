import { Redis, type RedisOptions } from 'ioredis';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

/**
 * Where Redis is: REDIS_URL when set (rediss:// or REDIS_TLS=true turns on TLS, which Upstash needs),
 * otherwise REDIS_HOST / REDIS_PORT / REDIS_PASSWORD. Shared by the app's client and the job queues.
 */
export function redisConnectionOptions(): Pick<RedisOptions, 'host' | 'port' | 'username' | 'password' | 'db' | 'tls'> {
  // Takes the redis:// or rediss:// part even if a whole "redis-cli --tls -u <url>" line was pasted.
  const raw = env.REDIS_URL?.match(/rediss?:\/\/\S+/)?.[0];
  let u: URL | null = null;
  try {
    u = raw ? new URL(raw) : null;
  } catch {
    u = null;
  }
  if (env.REDIS_URL && !u) logger.error('REDIS_URL is not a redis:// or rediss:// URL — using REDIS_HOST/REDIS_PORT instead');
  if (u) {
    // Upstash only takes TLS, so it's on for their hosts even when the URL says redis://.
    const tls = u.protocol === 'rediss:' || env.REDIS_TLS || u.hostname.endsWith('.upstash.io');
    return {
      host: u.hostname,
      port: Number(u.port) || 6379,
      username: u.username ? decodeURIComponent(u.username) : undefined,
      password: u.password ? decodeURIComponent(u.password) : undefined,
      db: u.pathname.length > 1 ? Number(u.pathname.slice(1)) || 0 : env.REDIS_DB,
      tls: tls ? { servername: u.hostname } : undefined,
    };
  }
  return {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD || undefined,
    db: env.REDIS_DB,
    tls: env.REDIS_TLS ? { servername: env.REDIS_HOST } : undefined,
  };
}

class RedisConnection {
  private static instance: Redis | null = null;

  public static getInstance(): Redis {
    if (!RedisConnection.instance) {
      RedisConnection.instance = new Redis({
        ...redisConnectionOptions(),
        lazyConnect: true,
        maxRetriesPerRequest: 3,
        retryStrategy(times) {
          const delay = Math.min(times * 200, 2000);
          return delay;
        },
      });

      RedisConnection.instance.on('error', (err: Error) => {
        logger.warn(`Redis Error: ${err.message}`);
      });
    }

    return RedisConnection.instance;
  }

  public static async checkHealth(): Promise<{
    isHealthy: boolean;
    latencyMs: number;
    error?: string;
  }> {
    const start = Date.now();
    try {
      const client = RedisConnection.getInstance();
      if (client.status !== 'ready') {
        await client.connect().catch(() => {});
      }
      const response = await client.ping();
      const isHealthy = response === 'PONG';
      return { isHealthy, latencyMs: Date.now() - start };
    } catch (err) {
      return {
        isHealthy: false,
        latencyMs: Date.now() - start,
        error: err instanceof Error ? err.message : 'Redis connection failed',
      };
    }
  }

  public static async disconnect(): Promise<void> {
    if (RedisConnection.instance) {
      await RedisConnection.instance.quit().catch(() => {});
      RedisConnection.instance = null;
      logger.info('Redis disconnected cleanly');
    }
  }
}

export const redis = RedisConnection.getInstance();

/*
 * Single round-trip helpers. Production Redis can be far from the API (each call is a network round trip), so
 * read-then-write pairs on the chat path are done in one atomic script instead of two calls.
 */
const INCR_WITH_TTL = `local v = redis.call('INCR', KEYS[1]) if v == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return v`;
const EXPIRE_IF_EQUALS = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('EXPIRE', KEYS[1], ARGV[2]) end return 0`;
const DEL_IF_EQUALS = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;

/** INCR, and set the expiry when the key is new — one round trip. */
export async function incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
  return Number(await redis.eval(INCR_WITH_TTL, 1, key, String(ttlSeconds)));
}

/** Refresh the expiry only if the key still holds `value` (lock extend) — one round trip. */
export async function expireIfEquals(key: string, value: string, ttlSeconds: number): Promise<boolean> {
  return Number(await redis.eval(EXPIRE_IF_EQUALS, 1, key, value, String(ttlSeconds))) === 1;
}

/** Delete only if the key still holds `value` (lock release) — one round trip, and atomic. */
export async function delIfEquals(key: string, value: string): Promise<boolean> {
  return Number(await redis.eval(DEL_IF_EQUALS, 1, key, value)) === 1;
}
export const checkRedisHealth = RedisConnection.checkHealth;
export const disconnectRedis = RedisConnection.disconnect;
