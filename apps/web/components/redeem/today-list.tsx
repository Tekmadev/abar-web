import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { RedemptionActivity } from '@tekmadev/abar-shared/schemas';
import { CircleCheck, CircleX } from 'lucide-react';

import { activityRow, clockTime } from '@/lib/redeem/labels';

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
            const done = item.result === 'redeemed';
            return (
              <li key={item.id} className="flex items-center gap-3 py-3">
                {done ? (
                  <CircleCheck aria-hidden="true" className="size-6 shrink-0 text-success" />
                ) : (
                  <CircleX aria-hidden="true" className="size-6 shrink-0 text-danger" />
                )}
                <div className="flex min-w-0 flex-1 flex-col">
                  <p className="truncate text-body font-semibold text-ink">{title}</p>
                  <p className="text-small text-muted">{detail}</p>
                </div>
                <time dateTime={item.at} className="shrink-0 text-small text-muted tabular-nums">
                  {clockTime(item.at, timeZone)}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
