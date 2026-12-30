import { describe, it, expect, beforeEach } from 'vitest';
import { rateLimit, resetRateLimits, getClientIp } from '@/lib/rateLimit';

const WINDOW = 60_000;

describe('rate limiter', () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it('RL-01 allows up to the limit and reports remaining', () => {
    for (let i = 0; i < 3; i++) {
      const r = rateLimit('k', 3, WINDOW);
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(2 - i);
    }
  });

  it('RL-02 blocks further attempts once the limit is exceeded', () => {
    for (let i = 0; i < 3; i++) rateLimit('k', 3, WINDOW);

    const blocked = rateLimit('k', 3, WINDOW);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
    expect(blocked.retryAfterSec).toBeLessThanOrEqual(60);
  });

  it('RL-03 keeps different keys independent', () => {
    rateLimit('a', 2, WINDOW);
    rateLimit('a', 2, WINDOW);
    expect(rateLimit('a', 2, WINDOW).allowed).toBe(false);
    expect(rateLimit('b', 2, WINDOW).allowed).toBe(true);
  });

  it('RL-04 getClientIp takes first x-forwarded-for entry, falls back to "local"', () => {
    const withFwd = new Headers({ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' });
    expect(getClientIp({ headers: withFwd })).toBe('203.0.113.5');
    expect(getClientIp({ headers: new Headers() })).toBe('local');
  });
});
