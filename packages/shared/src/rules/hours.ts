import type { OpeningHours } from '../schemas/restaurant';
import { isInWeeklyWindow, type LocalMoment } from './time';

/** Whether a restaurant with these opening hours is open at `moment` (its local time). */
export function isOpenAt(hours: OpeningHours, moment: LocalMoment): boolean {
  return hours.some((period) => isInWeeklyWindow(moment, [period.day], period.open, period.close));
}
