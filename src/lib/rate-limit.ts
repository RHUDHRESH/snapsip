export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  count: number;
  windowStartMs: number;
}

/**
 * O(1) bounded in-memory rate limiter using Map insertion-order eviction
 * to prevent unbounded memory growth under IP-spoofing or burst traffic.
 */
export class BoundedRateLimiter {
  private readonly buckets = new Map<string, BucketEntry>();
  private readonly maxKeys: number;

  constructor(maxKeys = 10_000) {
    this.maxKeys = maxKeys;
  }

  check(
    key: string,
    limit: number,
    windowMs: number,
    nowMs = Date.now()
  ): RateLimitResult {
    const existing = this.buckets.get(key);

    if (!existing || nowMs - existing.windowStartMs >= windowMs) {
      // Refresh LRU position on reset
      if (existing) {
        this.buckets.delete(key);
      } else if (this.buckets.size >= this.maxKeys) {
        // O(1) oldest-key eviction
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) {
          this.buckets.delete(oldestKey);
        }
      }

      const nextEntry: BucketEntry = { count: 1, windowStartMs: nowMs };
      this.buckets.set(key, nextEntry);
      return {
        allowed: true,
        remaining: Math.max(0, limit - 1),
        limit,
        resetAtMs: nowMs + windowMs,
        retryAfterSeconds: 0,
      };
    }

    const resetAtMs = existing.windowStartMs + windowMs;
    if (existing.count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        limit,
        resetAtMs,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000)),
      };
    }

    existing.count += 1;
    // Move to most-recently-used position in O(1)
    this.buckets.delete(key);
    this.buckets.set(key, existing);

    return {
      allowed: true,
      remaining: Math.max(0, limit - existing.count),
      limit,
      resetAtMs,
      retryAfterSeconds: 0,
    };
  }

  reset(): void {
    this.buckets.clear();
  }
}

const globalForRateLimit = globalThis as unknown as {
  __snapsipRateLimiter?: BoundedRateLimiter;
};

export const rateLimiter =
  globalForRateLimit.__snapsipRateLimiter ?? new BoundedRateLimiter(10_000);

if (process.env.NODE_ENV !== "production") {
  globalForRateLimit.__snapsipRateLimiter = rateLimiter;
}

export function extractClientKey(request: Request, fallbackSub?: string): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const firstIp = forwarded?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  const ip = firstIp || realIp || "local";
  return fallbackSub ? `${ip}:${fallbackSub}` : ip;
}
