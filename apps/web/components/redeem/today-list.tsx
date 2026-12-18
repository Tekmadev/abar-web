import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { RedemptionActivity } from '@tekmadev/abar-shared/schemas';

import { activityOutcome, activityRow, clockTime } from '@/lib/redeem/labels';

import { ActivityRow } from './activity-row';

/** D1: the last codes tried today, newest first, so a question a minute later has an answer. */
export function TodayList({ items, timeZone }: { items: RedemptionActivity[]; timeZone: string }) {
  return (
    <section aria-labelledby="redeem-today" className="flex flex-col gap-3">
      <h2 id="redeem-today" className="font-heading text-h3 text-ink">
        {tStaff('redeem.today.title')}
      </h2>
      {items.length === 0 ? (
        <p className="text-body text-muted">{tStaff('redeem.today.empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-card bg-surface px-4 ring-line">
          {items.map((item) => {
            const { title, detail } = activityRow(item);
            return (
              <ActivityRow
                key={item.id}
                outcome={activityOutcome(item)}
                title={title}
                detail={detail}
                at={item.at}
                when={clockTime(item.at, timeZone)}
              />
            );
          })}
        </ul>
      )}
    </section>
  );
}
