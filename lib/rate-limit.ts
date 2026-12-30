/**
 * Best-effort in-memory sliding-window rate limiter for route handlers.
 *
 * Scoped per server instance (serverless instances do not share memory), so it
 * throttles abuse per warm instance rather than providing a global quota. Good
 * enough to stop a single client hammering the paid Woolworths proxy.
 */
type Bucket = { hits: number[] }

const buckets = new Map<string, Bucket>()
const MAX_BUCKETS = 5000

export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
): { ok: boolean; retryAfterSeconds: number } {
  const now = Date.now()
  const cutoff = now - windowMs

  if (buckets.size >= MAX_BUCKETS && !buckets.has(key)) {
    for (const [bucketKey, bucket] of buckets) {
      const last = bucket.hits[bucket.hits.length - 1] ?? 0
      if (last <= cutoff) buckets.delete(bucketKey)
    }
  }

  const hits = (buckets.get(key)?.hits ?? []).filter((t) => t > cutoff)

  if (hits.length >= limit) {
    buckets.set(key, { hits })
    const oldest = hits[0] ?? now
    return {
      ok: false,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)),
    }
  }

  hits.push(now)
  buckets.set(key, { hits })
  return { ok: true, retryAfterSeconds: 0 }
}
