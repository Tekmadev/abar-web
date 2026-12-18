import type {
  ManagedPointsReward,
  PointsRewardError,
  StaffError,
  StaffMember,
} from '@tekmadev/abar-shared/schemas';

/** The answer to "Save" and "Remove" on the Staff page. The page's list comes with it. */
export type StaffActionResult =
  | { ok: true; staff: StaffMember }
  | { ok: false; error: StaffError | 'signed_out' | 'unavailable' };

/** The answer to "Save", "Stop" and "Offer again" on the Rewards page. Its list comes with it. */
export type PointsRewardActionResult =
  | { ok: true; reward: ManagedPointsReward }
  | { ok: false; error: PointsRewardError | 'signed_out' | 'unavailable' };
