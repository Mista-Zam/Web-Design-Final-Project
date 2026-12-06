import { ApiError } from '../services/utils.js';

/**
 * Small fixed-window rate limiter. It keeps counters in memory (suitable for a
 * single-process deployment) and emits standard RateLimit headers so clients
 * and reviewers can see the active policy.
 */
export function createRateLimiter({
  windowMs = 60_000,
  max = 600,
  keyGenerator = (req) => req.ip || 'unknown',
  message = 'Too many requests. Please slow down and try again shortly.',
  code = 'RATE_LIMITED',
} = {}) {
  const buckets = new Map();

  function prune(now) {
    if (buckets.size < 10_000) return;
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }

  return function rateLimiter(req, res, next) {
    if (req.method === 'OPTIONS') return next();
    const now = Date.now();
    const key = String(keyGenerator(req) || 'unknown');
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
      prune(now);
    }

    bucket.count += 1;
    const remaining = Math.max(0, max - bucket.count);
    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (bucket.count > max) {
      res.setHeader('Retry-After', String(resetSeconds));
      return next(new ApiError(429, message, code, { retryAfterSeconds: resetSeconds }));
    }
    return next();
  };
}
