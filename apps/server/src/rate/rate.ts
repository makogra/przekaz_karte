/**
 * Minimal in-memory sliding-window rate limiter. Memory only, so it resets on
 * restart — acceptable for join/login throttling (docs/architecture.md §6).
 */
export interface RateLimitResult {
  allowed: boolean;
  /** Seconds to wait before retrying when not allowed. */
  retryAfterSec: number;
}

export class InMemoryRateLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private readonly windowMs: number,
    private readonly limit: number,
  ) {}

  check(key: string): RateLimitResult {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > cutoff);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      const oldest = recent[0] ?? now;
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000)) };
    }
    recent.push(now);
    this.hits.set(key, recent);
    return { allowed: true, retryAfterSec: 0 };
  }
}