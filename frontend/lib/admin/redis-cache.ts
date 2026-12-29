import "server-only";

import Redis from "ioredis";

interface MemoryEntry {
  expiresAt: number;
  value: unknown;
}

const REDIS_PREFIX = "omnix:admin:";
const MAX_L1_ENTRIES = 128;

// Shared across Next.js hot reloads in the same Node worker.
const globalForAdminCache = globalThis as unknown as {
  __omnixAdminL1Cache?: Map<string, MemoryEntry>;
  __omnixAdminInFlight?: Map<string, Promise<unknown>>;
  __omnixAdminRedis?: Redis | null;
  __omnixAdminRedisUrl?: string;
};

const l1Cache =
  globalForAdminCache.__omnixAdminL1Cache ?? new Map<string, MemoryEntry>();
globalForAdminCache.__omnixAdminL1Cache = l1Cache;

const inFlight =
  globalForAdminCache.__omnixAdminInFlight ??
  new Map<string, Promise<unknown>>();
globalForAdminCache.__omnixAdminInFlight = inFlight;

function getRedisClient(): Redis | null {
  const url = process.env.REDIS_URL?.trim();
  if (!url) return null;

  if (
    globalForAdminCache.__omnixAdminRedis &&
    globalForAdminCache.__omnixAdminRedisUrl === url
  ) {
    return globalForAdminCache.__omnixAdminRedis;
  }

  try {
    const client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 2500,
      commandTimeout: 2000,
      enableOfflineQueue: false,
      tls: url.startsWith("rediss://") ? {} : undefined,
    });
    client.on("error", () => {
      // Fail open to L1 memory + origin DB/PostHog without crashing requests.
    });
    globalForAdminCache.__omnixAdminRedis = client;
    globalForAdminCache.__omnixAdminRedisUrl = url;
    return client;
  } catch {
    return null;
  }
}

function getL1<T>(key: string): T | null {
  const entry = l1Cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    l1Cache.delete(key);
    return null;
  }
  return entry.value as T;
}

function setL1<T>(key: string, value: T, ttlSeconds: number) {
  if (l1Cache.size >= MAX_L1_ENTRIES) {
    const firstKey = l1Cache.keys().next().value;
    if (firstKey) l1Cache.delete(firstKey);
  }
  l1Cache.set(key, {
    expiresAt: Date.now() + ttlSeconds * 1000,
    value,
  });
}

/**
 * 2-tier cache for Admin Dashboard reads:
 * - L1: in-process Map (<1 ms on repeated tab clicks)
 * - L2: Redis (shared across restarts/workers, ~40-80 ms)
 * - Single-flight lock prevents thundering herds on simultaneous clicks.
 */
export async function cachedAdminFetch<T>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
  shouldCache?: (value: T) => boolean,
): Promise<T> {
  const fullKey = `${REDIS_PREFIX}${key}`;

  // Tier 1: hot in-memory hit (<1 ms)
  const hot = getL1<T>(fullKey);
  if (hot !== null) return hot;

  // Coalesce concurrent misses for the same key
  const pending = inFlight.get(fullKey);
  if (pending) return (await pending) as T;

  const task = (async (): Promise<T> => {
    // Tier 2: shared Redis hit
    const redis = getRedisClient();
    if (redis) {
      try {
        if (redis.status === "wait") {
          await redis.connect();
        }
        const raw = await redis.get(fullKey);
        if (raw) {
          const parsed = JSON.parse(raw) as T;
          setL1(fullKey, parsed, Math.min(ttlSeconds, 60));
          return parsed;
        }
      } catch {
        // Fall through to origin fetcher
      }
    }

    // Tier 3: origin DB / PostHog fetch
    const value = await fetcher();
    const allow = shouldCache ? shouldCache(value) : true;
    if (allow) {
      setL1(fullKey, value, Math.min(ttlSeconds, 60));
      if (redis) {
        try {
          if (redis.status === "wait") {
            await redis.connect();
          }
          await redis.set(fullKey, JSON.stringify(value), "EX", ttlSeconds);
        } catch {
          // Ignore Redis write errors
        }
      }
    }
    return value;
  })();

  inFlight.set(fullKey, task);
  try {
    return await task;
  } finally {
    inFlight.delete(fullKey);
  }
}

async function scanAndDelete(redis: Redis, pattern: string): Promise<number> {
  let cursor = "0";
  let deleted = 0;
  do {
    const [nextCursor, keys] = await redis.scan(
      cursor,
      "MATCH",
      pattern,
      "COUNT",
      100,
    );
    cursor = nextCursor;
    if (keys.length > 0) {
      deleted += await redis.del(...keys);
    }
  } while (cursor !== "0");
  return deleted;
}

export async function invalidateAdminRedisCache(
  subPrefix = "",
): Promise<{ clearedL1: number; clearedRedis: number }> {
  const prefix = `${REDIS_PREFIX}${subPrefix}`;
  let clearedL1 = 0;
  for (const key of Array.from(l1Cache.keys())) {
    if (key.startsWith(prefix)) {
      l1Cache.delete(key);
      clearedL1 += 1;
    }
  }

  let clearedRedis = 0;
  const redis = getRedisClient();
  if (redis) {
    try {
      if (redis.status === "wait") {
        await redis.connect();
      }
      clearedRedis = await scanAndDelete(redis, `${prefix}*`);
    } catch {
      // ignore if Redis unreachable
    }
  }

  return { clearedL1, clearedRedis };
}

/**
 * Best-effort invalidation of FastAPI's `omnix:user_ok:{user_id}` L2 auth cache
 * so bans/unbans take effect immediately on backend API calls (L1 workers still
 * expire within their short 30s TTL).
 */
export async function invalidateFastApiUserOkCache(
  userIds: string[],
): Promise<void> {
  if (userIds.length === 0) return;
  const redis = getRedisClient();
  if (!redis) return;
  try {
    if (redis.status === "wait") {
      await redis.connect();
    }
    const keys = userIds.map((id) => `omnix:user_ok:${id}`);
    await redis.del(...keys);
  } catch {
    // ignore if Redis unreachable; FastAPI TTL will still expire within 30s
  }
}
