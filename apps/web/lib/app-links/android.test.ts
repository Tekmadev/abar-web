import { describe, expect, it } from 'vitest';

import { ANDROID_APPS, type AndroidApp, assetLinks, includeTestBuilds } from './android';

const STORE_APP: AndroidApp = {
  packageName: 'food.abar.app',
  sha256CertFingerprints: [Array.from({ length: 32 }, () => 'AB').join(':')],
  testBuild: false,
};

describe('Android apps', () => {
  it('names each package once, with SHA-256 fingerprints as keytool prints them', () => {
    const names = ANDROID_APPS.map((app) => app.packageName);
    expect(new Set(names).size).toBe(names.length);
    for (const app of ANDROID_APPS) {
      expect(app.packageName).toMatch(/^food\.abar\.app(\.[a-z]+)?$/);
      expect(app.sha256CertFingerprints.length).toBeGreaterThan(0);
      for (const fingerprint of app.sha256CertFingerprints) {
        expect(fingerprint).toMatch(/^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/);
      }
    }
  });

  it('lists only test builds until the store app joins', () => {
    expect(ANDROID_APPS.map((app) => app.packageName)).toEqual([
      'food.abar.app.preview',
      'food.abar.app.dev',
    ]);
    expect(ANDROID_APPS.map((app) => app.testBuild)).toEqual([true, true]);
  });
});

describe('assetLinks', () => {
  it('writes Digital Asset Links statements', () => {
    expect(assetLinks([STORE_APP], { includeTestBuilds: false })).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'food.abar.app',
          sha256_cert_fingerprints: STORE_APP.sha256CertFingerprints,
        },
      },
    ]);
  });

  it('leaves test builds out when asked', () => {
    const apps = [...ANDROID_APPS, STORE_APP];
    expect(assetLinks(apps, { includeTestBuilds: true })).toHaveLength(3);
    expect(assetLinks(apps, { includeTestBuilds: false })).toHaveLength(1);
    expect(assetLinks(ANDROID_APPS, { includeTestBuilds: false })).toEqual([]);
  });
});

describe('includeTestBuilds', () => {
  it('lets test builds open abar.food links before launch', () => {
    expect(includeTestBuilds({ vercelEnv: 'production', flag: undefined })).toBe(true);
    expect(includeTestBuilds({ vercelEnv: 'production', flag: true })).toBe(true);
  });

  it('stops at launch, so an app signed with the public debug key cannot catch diners links', () => {
    expect(includeTestBuilds({ vercelEnv: 'production', flag: false })).toBe(false);
  });

  it('keeps them on previews and in development', () => {
    expect(includeTestBuilds({ vercelEnv: 'preview', flag: false })).toBe(true);
    expect(includeTestBuilds({ vercelEnv: undefined, flag: undefined })).toBe(true);
  });
});
