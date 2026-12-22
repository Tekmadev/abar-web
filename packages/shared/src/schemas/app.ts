import { z } from 'zod';

import { HttpsUrl, Timestamp } from './common';

/** Builds of the diner app: the `app_variant` enum. */
export const APP_VARIANTS = ['development', 'preview', 'production'] as const;
export type AppVariant = (typeof APP_VARIANTS)[number];

/** The phones the diner app is built for: the `app_platform` enum. */
export const APP_PLATFORMS = ['android', 'ios'] as const;
export type AppPlatform = (typeof APP_PLATFORMS)[number];

/** A version people see, such as `1.2.0`. */
export const AppVersion = z.string().regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/);

/** The arguments of `get_latest_app_release()`. */
export const LatestAppReleaseInput = z.strictObject({
  p_variant: z.enum(APP_VARIANTS),
  p_platform: z.enum(APP_PLATFORMS),
});
export type LatestAppReleaseInput = z.infer<typeof LatestAppReleaseInput>;

/**
 * The row `get_latest_app_release()` returns: the newest build for a variant and platform, and
 * the oldest build that still works (null when every build does).
 */
export const AppRelease = z
  .object({
    version: AppVersion,
    build_number: z.int().min(1),
    install_url: HttpsUrl,
    min_supported_build: z.int().min(1).nullable(),
    released_at: Timestamp,
  })
  .refine(
    (release) =>
      release.min_supported_build === null || release.min_supported_build <= release.build_number,
    {
      error: 'The oldest working build cannot be newer than the build',
      path: ['min_supported_build'],
    },
  );
export type AppRelease = z.infer<typeof AppRelease>;

/**
 * What the website's page for the check against robots (`ROBOT_CHECK_PATH`) tells the app that
 * opened it in a web view, as JSON through `window.ReactNativeWebView.postMessage`:
 * - `token`: goes with one request for a code or an anonymous sign-in, as Supabase's
 *   `captchaToken`, within five minutes;
 * - `press`: the page now shows a box the person has to press, so the app brings it into view;
 * - `failed`: there is no token. Loading the page again starts over.
 */
export const RobotCheckMessage = z.discriminatedUnion('robotCheck', [
  z.object({ robotCheck: z.literal('token'), token: z.string().min(1).max(2048) }),
  z.object({ robotCheck: z.literal('press') }),
  z.object({ robotCheck: z.literal('failed') }),
]);
export type RobotCheckMessage = z.infer<typeof RobotCheckMessage>;
