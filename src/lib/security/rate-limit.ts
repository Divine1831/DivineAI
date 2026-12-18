import { securityConfig } from "@/lib/env";

/**
 * In-memory sliding-window rate limiter.
 * Suitable for a single serverless instance; for multi-region deployments swap
 * the store for Redis/Upstash without changing call sites.
 */
type Bucket = { hits: number[] };

const store = new Map<string, Bucket>();
let lastSweep = Date.now();

function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  const cutoff = now - 10 * 60_000;
  for (const [key, bucket] of store) {
    bucket.hits = bucket.hits.filter((t) => t > cutoff);
    if (bucket.hits.length === 0) store.delete(key);
  }
}

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  limit: number;
  retryAfterMs: number;
}

export function rateLimit(key: string, limit = securityConfig.rateLimitMax, windowMs = securityConfig.rateLimitWindowMs): RateLimitResult {
  const now = Date.now();
  sweep(now);
  const bucket = store.get(key) ?? { hits: [] };
  bucket.hits = bucket.hits.filter((t) => t > now - windowMs);
  if (bucket.hits.length >= limit) {
    store.set(key, bucket);
    const retryAfterMs = Math.max(1000, bucket.hits[0] + windowMs - now);
    return { ok: false, remaining: 0, limit, retryAfterMs };
  }
  bucket.hits.push(now);
  store.set(key, bucket);
  return { ok: true, remaining: limit - bucket.hits.length, limit, retryAfterMs: 0 };
}

/** Throws a 429-shaped error when the caller exceeds the configured window. */
export function enforceRateLimit(key: string, limit?: number, windowMs?: number) {
  const result = rateLimit(key, limit, windowMs);
  if (!result.ok) {
    const error = new Error(
      `Too many requests. Please wait ${Math.ceil(result.retryAfterMs / 1000)} seconds and try again.`,
    ) as Error & { status: number; code: string; retryAfterMs: number };
    error.status = 429;
    error.code = "rate_limited";
    error.retryAfterMs = result.retryAfterMs;
    throw error;
  }
  return result;
}
