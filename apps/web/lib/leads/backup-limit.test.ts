/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { BACKUP_EMAIL_LIMITS, createBackupEmailLimiter } from './backup-limit';

const MINUTE = 60_000;
const START = Date.parse('2026-12-12T16:00:00.000Z');
const IP_A = 'a'.repeat(64);
const IP_B = 'b'.repeat(64);

/** A different IP hash for each number, so only the instance limits apply. */
function ip(n: number): string {
  return n.toString(16).padStart(64, '0');
}

describe('createBackupEmailLimiter', () => {
  it('uses the database budget per IP, and its own limits per instance', () => {
    expect(BACKUP_EMAIL_LIMITS).toEqual({
      perIp: { max: 5, windowMs: 10 * MINUTE },
      instance: [
        { max: 20, windowMs: 60 * MINUTE },
        { max: 50, windowMs: 24 * 60 * MINUTE },
      ],
    });
  });

  it('allows five emails per IP in ten minutes, then none until the first is ten minutes old', () => {
    const limiter = createBackupEmailLimiter();
    for (let i = 0; i < 5; i += 1) expect(limiter.take(IP_A, START + i * MINUTE)).toBe(true);
    expect(limiter.take(IP_A, START + 5 * MINUTE)).toBe(false);
    expect(limiter.take(IP_A, START + 10 * MINUTE - 1)).toBe(false);
    // The first email leaves the window: room for one more.
    expect(limiter.take(IP_A, START + 10 * MINUTE)).toBe(true);
    expect(limiter.take(IP_A, START + 10 * MINUTE)).toBe(false);
  });

  it('gives each IP its own budget', () => {
    const limiter = createBackupEmailLimiter();
    for (let i = 0; i < 5; i += 1) expect(limiter.take(IP_A, START)).toBe(true);
    expect(limiter.take(IP_A, START)).toBe(false);
    expect(limiter.take(IP_B, START)).toBe(true);
  });

  it('does not count a refused email, so waiting is enough', () => {
    const limiter = createBackupEmailLimiter();
    for (let i = 0; i < 5; i += 1) limiter.take(IP_A, START);
    for (let i = 0; i < 100; i += 1) expect(limiter.take(IP_A, START + 9 * MINUTE)).toBe(false);
    expect(limiter.take(IP_A, START + 10 * MINUTE)).toBe(true);
  });

  it('allows twenty emails an hour on one instance, whatever their addresses', () => {
    const limiter = createBackupEmailLimiter();
    for (let i = 0; i < 20; i += 1) expect(limiter.take(ip(i), START + i * MINUTE)).toBe(true);
    expect(limiter.take(ip(20), START + 30 * MINUTE)).toBe(false);
    expect(limiter.take(undefined, START + 30 * MINUTE)).toBe(false);
    // An hour after the first one, there is room again.
    expect(limiter.take(ip(21), START + 60 * MINUTE)).toBe(true);
  });

  it('allows fifty emails a day on one instance', () => {
    const limiter = createBackupEmailLimiter();
    // Twenty an hour, the most the hourly limit allows: fifty by the third hour.
    for (let i = 0; i < 50; i += 1) {
      const hour = Math.floor(i / 20);
      expect(limiter.take(ip(i), START + hour * 60 * MINUTE + (i % 20) * MINUTE)).toBe(true);
    }
    const laterThatDay = START + 23 * 60 * MINUTE;
    expect(limiter.take(ip(50), laterThatDay)).toBe(false);
    expect(limiter.take(ip(51), START + 24 * 60 * MINUTE)).toBe(true);
  });

  it('counts an unknown IP towards the instance limits only, as the database does', () => {
    const limiter = createBackupEmailLimiter();
    for (let i = 0; i < 20; i += 1) expect(limiter.take(undefined, START)).toBe(true);
    expect(limiter.take(undefined, START)).toBe(false);
    expect(limiter.take(IP_A, START)).toBe(false);
  });

  it('keeps separate counts for separate limiters', () => {
    const first = createBackupEmailLimiter();
    const second = createBackupEmailLimiter();
    for (let i = 0; i < 5; i += 1) first.take(IP_A, START);
    expect(first.take(IP_A, START)).toBe(false);
    expect(second.take(IP_A, START)).toBe(true);
  });

  it('takes other limits', () => {
    const limiter = createBackupEmailLimiter({
      perIp: { max: 1, windowMs: MINUTE },
      instance: [{ max: 2, windowMs: MINUTE }],
    });
    expect(limiter.take(IP_A, START)).toBe(true);
    expect(limiter.take(IP_A, START)).toBe(false);
    expect(limiter.take(IP_B, START)).toBe(true);
    expect(limiter.take(ip(3), START)).toBe(false);
  });
});
