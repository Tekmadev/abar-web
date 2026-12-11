import { afterEach, describe, expect, it, vi } from 'vitest';

const captureException = vi.fn();
vi.mock('@sentry/nextjs', () => ({ captureException }));

const env = { NEXT_PUBLIC_SENTRY_DSN: undefined as string | undefined };
vi.mock('@/lib/env/public', () => ({ publicEnv: env }));

const { reportError } = await import('./report-error');

afterEach(() => {
  captureException.mockReset();
  env.NEXT_PUBLIC_SENTRY_DSN = undefined;
});

describe('reportError', () => {
  it('does nothing without a DSN', async () => {
    reportError(new Error('boom'));
    await Promise.resolve();
    expect(captureException).not.toHaveBeenCalled();
  });

  it('sends errors with their digest when Sentry is configured', async () => {
    env.NEXT_PUBLIC_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';
    const error = Object.assign(new Error('boom'), { digest: 'abc123' });
    reportError(error);
    await vi.waitFor(() => {
      expect(captureException).toHaveBeenCalledWith(error, { tags: { digest: 'abc123' } });
    });
  });

  it('sends values that are not errors as they are', async () => {
    env.NEXT_PUBLIC_SENTRY_DSN = 'https://key@example.ingest.sentry.io/1';
    reportError('a string');
    await vi.waitFor(() => {
      expect(captureException).toHaveBeenCalledWith('a string', undefined);
    });
  });
});
