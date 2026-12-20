'use client';

import { Button } from '@/components/ui/button';
import { track } from '@/lib/analytics/client';
import type { NextStep } from '@/lib/dashboard/home-flow';

/** Leads to what the home page says to do next, and counts which of them an owner took up. */
export function HomeNextLink({
  step,
  restaurant,
  href,
  children,
}: {
  step: NextStep;
  /** Its slug. */
  restaurant: string;
  href: string;
  children: string;
}) {
  return (
    <Button asChild size="sm">
      <a
        href={href}
        onClick={() => {
          track('next_step_opened', { restaurant, step });
        }}
      >
        {children}
      </a>
    </Button>
  );
}
