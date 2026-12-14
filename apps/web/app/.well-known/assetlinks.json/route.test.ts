/** @vitest-environment node */
import type * as NextServer from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const connection = vi.fn(() => Promise.resolve());
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof NextServer>()),
  connection,
}));

const { GET } = await import('./route');

afterEach(() => {
  vi.unstubAllEnvs();
});

async function packages(): Promise<unknown[]> {
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toMatch(/^application\/json/);
  const body = (await response.json()) as { target: { package_name: string } }[];
  return body.map((statement) => statement.target.package_name);
}

describe('GET /.well-known/assetlinks.json', () => {
  it('names the test builds before launch', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('ABAR_PRELAUNCH', '');
    expect(await packages()).toEqual(['food.abar.app.preview', 'food.abar.app.dev']);
    expect(connection).toHaveBeenCalled();
  });

  it('drops them at launch', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('ABAR_PRELAUNCH', '0');
    expect(await packages()).toEqual([]);
  });
});
