/**
 * Giới hạn tốc độ đơn giản trong bộ nhớ (cửa sổ trượt theo IP).
 * Đủ để chống lạm dụng API key của máy chủ; với hệ thống nhiều instance nên
 * thay bằng Redis/Upstash.
 */

const buckets = new Map<string, number[]>();
const MAX_TRACKED_KEYS = 5000;

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;
  const hits = (buckets.get(key) ?? []).filter((time) => time > windowStart);

  if (hits.length >= limit) {
    buckets.set(key, hits);
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000)),
    };
  }

  hits.push(now);
  buckets.set(key, hits);

  if (buckets.size > MAX_TRACKED_KEYS) {
    for (const [trackedKey, times] of buckets) {
      if (!times.some((time) => time > windowStart)) buckets.delete(trackedKey);
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}
