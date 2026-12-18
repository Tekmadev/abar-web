import { CircleCheck, CircleX, type LucideIcon, Undo2 } from 'lucide-react';

import { cn } from '@/lib/cn';
import type { ActivityOutcome } from '@/lib/redeem/labels';

export interface ActivityRowProps {
  /** How it ended: the icon says so, and the words say what happened. */
  outcome: ActivityOutcome;
  title: string;
  detail: string;
  /** When it happened, and how the list shows it. */
  at: string;
  when: string;
}

const ICONS: Record<ActivityOutcome, { icon: LucideIcon; className: string }> = {
  done: { icon: CircleCheck, className: 'text-success' },
  undone: { icon: Undo2, className: 'text-muted' },
  refused: { icon: CircleX, className: 'text-danger' },
};

/** One thing that happened at the counter: on the redeem screen and the owner's Staff page. */
export function ActivityRow({ outcome, title, detail, at, when }: ActivityRowProps) {
  const { icon: Icon, className } = ICONS[outcome];
  return (
    <li className="flex items-start gap-3 py-3">
      <Icon aria-hidden="true" className={cn('size-6 shrink-0', className)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start gap-3">
          <p className="min-w-0 flex-1 text-body font-semibold text-pretty wrap-anywhere text-ink">
            {title}
          </p>
          <time dateTime={at} className="shrink-0 pt-0.5 text-small text-muted tabular-nums">
            {when}
          </time>
        </div>
        {detail === '' ? null : <p className="text-small text-pretty text-muted">{detail}</p>}
      </div>
    </li>
  );
}
