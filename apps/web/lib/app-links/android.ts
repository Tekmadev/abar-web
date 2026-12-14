import { isPrelaunch, type PrelaunchInput } from '@/lib/routing/prelaunch';

/**
 * Android App Links (build plan section 12, app plan section 6): Android opens abar.food links
 * (`/r/*`, `/q/*`, `/rewards/*`) in the Abar app when `/.well-known/assetlinks.json` names the
 * app's package and signing key. The paths are set in the app; this file only vouches for it.
 */
export interface AndroidApp {
  packageName: string;
  /** SHA-256 of the signing certificate, as `keytool` prints it (`AB:CD:...`). */
  sha256CertFingerprints: readonly string[];
  /** A build for testers, signed with a key that is not secret. */
  testBuild: boolean;
}

/**
 * The React Native debug keystore, which every React Native project ships with. It is public, so
 * anyone can sign an app with it: apps signed with it may claim abar.food links only before
 * launch (see `includeTestBuilds`).
 */
const REACT_NATIVE_DEBUG_KEY =
  'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C';

/** The store app (`food.abar.app`) joins in app milestone M7, with its Play App Signing key. */
export const ANDROID_APPS = [
  {
    packageName: 'food.abar.app.preview',
    sha256CertFingerprints: [REACT_NATIVE_DEBUG_KEY],
    testBuild: true,
  },
  {
    packageName: 'food.abar.app.dev',
    sha256CertFingerprints: [REACT_NATIVE_DEBUG_KEY],
    testBuild: true,
  },
] as const satisfies readonly AndroidApp[];

/**
 * Test builds may open abar.food links until launch (`ABAR_PRELAUNCH=0` in production), and on
 * previews and in development. After launch, an app signed with the public debug key could
 * otherwise catch diners' links on any phone.
 */
export function includeTestBuilds(input: PrelaunchInput): boolean {
  return input.vercelEnv !== 'production' || isPrelaunch(input);
}

/** The Digital Asset Links statements for `/.well-known/assetlinks.json`. */
export function assetLinks(
  apps: readonly AndroidApp[],
  options: { includeTestBuilds: boolean },
): object[] {
  return apps
    .filter((app) => options.includeTestBuilds || !app.testBuild)
    .map((app) => ({
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: app.packageName,
        sha256_cert_fingerprints: [...app.sha256CertFingerprints],
      },
    }));
}
