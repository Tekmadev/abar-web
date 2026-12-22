import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  body?: ReactNode;
  /** The next step, usually a Button. */
  action?: ReactNode;
  /** Use `h1` when the empty state is the whole page, such as a not-found page. */
  headingLevel?: 'h1' | 'h2' | 'h3';
  className?: string;
}

/** What a list or page shows when there is nothing yet, with a clear next step. */
export function EmptyState({
  icon,
  title,
  body,
  action,
  headingLevel = 'h2',
  className,
}: EmptyStateProps) {
  const Heading = headingLevel;
  return (
    <div className={cn('flex flex-col items-center gap-3 px-6 py-10 text-center', className)}>
      <span
        aria-hidden="true"
        className="mb-1 flex size-16 items-center justify-center rounded-pill bg-primary-soft text-ink [&_svg]:size-7"
      >
        {icon}
      </span>
      <Heading
        className={cn(
          'font-heading text-balance text-ink',
          headingLevel === 'h1' ? 'text-h2' : 'text-h3',
        )}
      >
        {title}
      </Heading>
      {body ? <p className="max-w-sm text-body text-muted">{body}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
