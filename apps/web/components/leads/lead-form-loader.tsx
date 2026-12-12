'use client';

import { lazy, Suspense } from 'react';

import type { LeadFormProps } from './lead-form';

// A route loads the code of every client component its page imports, rendered or not. The
// opening-soon page imports this either way, so the form's code sits behind a dynamic import
// and loads only when the page renders the form (switch on). It is still prerendered into the
// HTML, so it works before JavaScript arrives. With the switch on it loads while the page
// starts, inside the page's 170 KB budget: Lighthouse CI measures that on /dev/opening-soon.
const LeadForm = lazy(() => import('./lead-form').then((module) => ({ default: module.LeadForm })));

export function LeadFormLoader(props: LeadFormProps) {
  return (
    <Suspense fallback={null}>
      <LeadForm {...props} />
    </Suspense>
  );
}
