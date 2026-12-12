/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from 'vitest';

const captureException = vi.fn();
const flush = vi.fn(() => Promise.resolve(true));
vi.mock('@sentry/nextjs', () => ({ captureException, flush }));

const publicVars = { NEXT_PUBLIC_SENTRY_DSN: undefined as string | undefined };
const serverVars = { SENTRY_DSN: undefined as string | undefined };
vi.mock('@/lib/env/public', () => ({ publicEnv: publicVars }));
vi.mock('@/lib/env/server', () => ({ serverEnv: serverVars }));

const { reportServerError } = await import('./report-server-error');

afterEach(() => {
  captureException.mockReset();
  flush.mockClear();
  publicVars.NEXT_PUBLIC_SENTRY_DSN = undefined;
  serverVars.SENTRY_DSN = undefined;
});

describe('reportServerError', () => {
  it('does nothing without a DSN', async () => {
    await reportServerError(new Error('boom'), 'lead-form');
    expect(captureException).not.toHaveBeenCalled();
    expect(flush).not.toHaveBeenCalled();
  });

  it('sends the error with its area and waits until it is sent', async () => {
    serverVars.SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';
    const error = new Error('boom');
    await reportServerError(error, 'lead-form');
    expect(captureException).toHaveBeenCalledWith(error, { tags: { area: 'lead-form' } });
    expect(flush).toHaveBeenCalledOnce();
  });

  it('falls back to the public DSN', async () => {
    publicVars.NEXT_PUBLIC_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';
    await reportServerError('a string', 'lead-form');
    expect(captureException).toHaveBeenCalledWith('a string', { tags: { area: 'lead-form' } });
  });
});
