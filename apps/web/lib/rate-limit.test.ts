/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { createWindowLimiter } from './rate-limit';

const MINUTE = 60_000;
const START = Date.parse('2026-12-15T16:00:00.000Z');
const LIMITS = {
  perKey: { max: 2, windowMs: 10 * MINUTE },
  instance: [{ max: 3, windowMs: 60 * MINUTE }],
};

describe('createWindowLimiter', () => {
  it('allows the per-key budget, then none until the oldest leaves the window', () => {
    const limiter = createWindowLimiter(LIMITS);
    expect(limiter.take('a', START)).toBe(true);
    expect(limiter.take('a', START + MINUTE)).toBe(true);
    expect(limiter.take('a', START + 2 * MINUTE)).toBe(false);
    expect(limiter.take('a', START + 10 * MINUTE)).toBe(true);
  });

  it('counts a refusal as nothing', () => {
    const limiter = createWindowLimiter(LIMITS);
    expect(limiter.take('a', START)).toBe(true);
    expect(limiter.take('a', START)).toBe(true);
    for (let i = 0; i < 5; i += 1) expect(limiter.take('a', START)).toBe(false);
    // Only the two that were let through count towards the instance.
    expect(limiter.take('b', START)).toBe(true);
    expect(limiter.take('c', START)).toBe(false);
  });

  it('holds the instance limit across keys, and for unknown keys', () => {
    const limiter = createWindowLimiter(LIMITS);
    expect(limiter.take('a', START)).toBe(true);
    expect(limiter.take(undefined, START)).toBe(true);
    expect(limiter.take(undefined, START)).toBe(true);
    expect(limiter.take('b', START)).toBe(false);
    expect(limiter.take(undefined, START)).toBe(false);
    expect(limiter.take('b', START + 60 * MINUTE)).toBe(true);
  });

  it('gives unknown keys no per-key limit', () => {
    const limiter = createWindowLimiter({ ...LIMITS, instance: [{ max: 10, windowMs: MINUTE }] });
    for (let i = 0; i < 10; i += 1) expect(limiter.take(undefined, START)).toBe(true);
    expect(limiter.take(undefined, START)).toBe(false);
  });
});
