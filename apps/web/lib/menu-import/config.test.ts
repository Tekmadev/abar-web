// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import { menuImportConfig, readImportHere } from './config';

const { readImport, publicEnv } = vi.hoisted(() => {
  const env: { NEXT_PUBLIC_SUPABASE_URL: string | undefined } = {
    NEXT_PUBLIC_SUPABASE_URL: 'https://exampleprodref.supabase.co',
  };
  return { readImport: vi.fn(() => Promise.resolve()), publicEnv: env };
});
vi.mock('./read', () => ({ readImport }));
vi.mock('@/lib/env/public', () => ({ publicEnv }));

afterEach(() => {
  vi.unstubAllEnvs();
  publicEnv.NEXT_PUBLIC_SUPABASE_URL = 'https://exampleprodref.supabase.co';
});

function turnOn() {
  vi.stubEnv('ABAR_MENU_IMPORT', '1');
  vi.stubEnv('ANTHROPIC_API_KEY', 'sk-ant-for-tests');
  vi.stubEnv('SUPABASE_SECRET_KEY', 'sb_secret_for_tests');
}

describe('the menu import', () => {
  it('is on with its switch and both keys', () => {
    turnOn();
    expect(menuImportConfig()).toMatchObject({ apiKey: 'sk-ant-for-tests' });
  });

  it.each(['ABAR_MENU_IMPORT', 'ANTHROPIC_API_KEY', 'SUPABASE_SECRET_KEY'])(
    'is off without %s',
    (name) => {
      turnOn();
      vi.stubEnv(name, '');
      expect(menuImportConfig()).toBeUndefined();
    },
  );

  it('is off without a database', () => {
    turnOn();
    publicEnv.NEXT_PUBLIC_SUPABASE_URL = undefined;
    expect(menuImportConfig()).toBeUndefined();
  });

  it('reads for less than the five minutes a server has', async () => {
    await readImportHere('an-import');
    expect(readImport).not.toHaveBeenCalled();
    turnOn();
    await readImportHere('an-import');
    expect(readImport).toHaveBeenCalledWith(
      'an-import',
      expect.objectContaining({ timeLimitMs: 270_000 }),
    );
  });
});
