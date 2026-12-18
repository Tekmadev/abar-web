import { CircleCheck, CircleX } from 'lucide-react';

export interface ActivityRowProps {
  /** Whether it went through: the icon says so, and the words say what happened. */
  done: boolean;
  title: string;
  detail: string;
  /** When it happened, and how the list shows it. */
  at: string;
  when: string;
}

/** One thing that happened with a code: on the redeem screen and the owner's Staff page. */
export function ActivityRow({ done, title, detail, at, when }: ActivityRowProps) {
  return (
    <li className="flex items-start gap-3 py-3">
      {done ? (
        <CircleCheck aria-hidden="true" className="size-6 shrink-0 text-success" />
      ) : (
        <CircleX aria-hidden="true" className="size-6 shrink-0 text-danger" />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-body font-semibold text-pretty wrap-anywhere text-ink">{title}</p>
        {detail === '' ? null : <p className="text-small text-muted">{detail}</p>}
      </div>
      <time dateTime={at} className="shrink-0 pt-0.5 text-small text-muted tabular-nums">
        {when}
      </time>
    </li>
  );
}
