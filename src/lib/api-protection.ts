type RateEntry = { count: number; resetAt: number };
type CacheEntry = { value: unknown; expiresAt: number };

const shared = globalThis as typeof globalThis & {
  apiRateLimits?: Map<string, RateEntry>;
  apiResponseCache?: Map<string, CacheEntry>;
};

const rates = shared.apiRateLimits ??= new Map();
const cache = shared.apiResponseCache ??= new Map();

export function checkRateLimit(
  headers: Headers,
  bucket: string,
  limit = 30,
  windowMs = 60_000,
) {
  if (headers.get("x-viewers-tube-edge-rate-limited") === "1") {
    return { allowed: true, retryAfter: 0 };
  }

  // Cloudflare overwrites CF-Connecting-IP at its edge.
  // Do not trust arbitrary client-supplied X-Forwarded-For values.
  const candidateIp = headers.get("cf-connecting-ip")?.trim();
  const ip = candidateIp &&
    candidateIp.length <= 64 &&
    !/[\\s,]/.test(candidateIp)
      ? candidateIp
      : "unknown";

  const key = `${bucket}:${ip}`;
  const now = Date.now();

  // Keep the per-isolate map bounded and remove expired entries.
  if (rates.size > 1000) {
    for (const [rateKey, rateEntry] of rates) {
      if (rateEntry.resetAt <= now) rates.delete(rateKey);
    }

    if (rates.size > 5000) {
      const targetSize = 4000;
      for (const rateKey of rates.keys()) {
        if (rates.size <= targetSize) break;
        rates.delete(rateKey);
      }
    }
  }

  const entry = rates.get(key);

  if (!entry || entry.resetAt <= now) {
    rates.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfter: 0 };
  }

  if (entry.count >= limit) {
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count++;
  return { allowed: true, retryAfter: 0 };
}

export function getApiCache<T>(key: string): T | null {
  const entry = cache.get(key);

  if (!entry || entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }

  return entry.value as T;
}

export function setApiCache<T>(key: string, value: T, ttlMs: number) {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });

  if (cache.size > 1000) {
    const now = Date.now();
    for (const [cacheKey, entry] of cache) {
      if (entry.expiresAt <= now) cache.delete(cacheKey);
    }
  }
}
