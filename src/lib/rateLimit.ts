/**
 * Rate limiter in-memory sederhana (jendela meluncur / sliding window).
 * Berlaku per instance server — cocok untuk deployment lokal (XAMPP).
 * Untuk multi-instance production, ganti dengan shared storage (mis. Redis).
 */

const buckets = new Map<string, number[]>();
const MAX_KEYS = 10_000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * Catat satu percobaan untuk `key`.
 * @param key     Kunci bucket (mis. "login:1.2.3.4:budi@example.com")
 * @param limit   Jumlah percobaan maksimum dalam jendela
 * @param windowMs Panjang jendela (ms)
 */
export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;

  const hits = (buckets.get(key) || []).filter((t) => t > cutoff);

  if (hits.length >= limit) {
    buckets.set(key, hits);
    const retryAfterSec = Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  hits.push(now);
  if (buckets.size >= MAX_KEYS) {
    // Jaga memori: buang bucket yang kosong / sudah kedaluwarsa
    for (const [k, v] of buckets) {
      if (v.length === 0 || v.every((t) => t <= cutoff)) buckets.delete(k);
    }
  }
  buckets.set(key, hits);
  return { allowed: true, remaining: limit - hits.length, retryAfterSec: 0 };
}

/** Reset semua bucket — hanya untuk testing. */
export function resetRateLimits(): void {
  buckets.clear();
}

/** Ambil IP klien dari header (x-forwarded-for bila ada, selain itu "local"). */
export function getClientIp(req: { headers: Headers }): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0].trim();
    if (first) return first;
  }
  return 'local';
}
