/**
 * What the diner app tells a diner about new builds, from the build it is running and the newest
 * build `get_latest_app_release()` returns.
 *
 * - `required`: the running build is older than the oldest build that still works. The app asks
 *   the diner to install the new build before going on.
 * - `available`: a newer build exists. The app offers it and the diner may wait.
 * - `current`: nothing newer, or nothing recorded. A running build that is not a whole number
 *   from 1 up (a development client has none) also counts as current.
 */
export type AppUpdateStatus = 'current' | 'available' | 'required';

/** The parts of a release the decision needs (`AppRelease` from the schemas has them). */
export interface AppReleaseBuilds {
  readonly build_number: number;
  readonly min_supported_build: number | null;
}

export function appUpdateStatus(
  runningBuild: number,
  latest: AppReleaseBuilds | null | undefined,
): AppUpdateStatus {
  if (!latest || !Number.isInteger(runningBuild) || runningBuild < 1) {
    return 'current';
  }
  if (latest.min_supported_build !== null && runningBuild < latest.min_supported_build) {
    return 'required';
  }
  return latest.build_number > runningBuild ? 'available' : 'current';
}
