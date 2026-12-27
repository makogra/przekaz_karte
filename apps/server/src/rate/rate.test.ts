import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { InMemoryRateLimiter } from './rate';

describe('InMemoryRateLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows up to the limit then blocks', () => {
    const limiter = new InMemoryRateLimiter(1000, 3);
    expect(limiter.check('a').allowed).toBe(true);
    expect(limiter.check('a').allowed).toBe(true);
    expect(limiter.check('a').allowed).toBe(true);
    const blocked = limiter.check('a');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });

  it('tracks different keys independently', () => {
    const limiter = new InMemoryRateLimiter(1000, 1);
    expect(limiter.check('a').allowed).toBe(true);
    expect(limiter.check('a').allowed).toBe(false);
    expect(limiter.check('b').allowed).toBe(true);
  });

  it('reopens the window after the window passes', () => {
    const limiter = new InMemoryRateLimiter(1000, 1);
    expect(limiter.check('a').allowed).toBe(true);
    expect(limiter.check('a').allowed).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(limiter.check('a').allowed).toBe(true);
  });
});