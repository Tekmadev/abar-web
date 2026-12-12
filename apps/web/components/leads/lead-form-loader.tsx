'use client';

import { lazy } from 'react';

import type { LeadFormProps } from './lead-form';

// A route loads the code of every client component its page imports, rendered or not. The
// opening-soon page imports this either way, so the form's code sits behind a dynamic import
// and loads only when the page renders the form (switch on). With the switch on it loads while
// the page starts, inside the page's 170 KB budget: Lighthouse CI measures that on
// /dev/opening-soon.
//
// There is deliberately no <Suspense> around it. While the server renders a form whose action
// keeps state (`useActionState`), React prepares that state for the form's hidden fields, which
// takes a moment. Inside a Suspense boundary, the page can be sent before that is done, and the
// form then arrives at the end of the page in a hidden block that only a script reveals. A
// person without JavaScript who sent the form would get a page with no form and no result.
// Without a boundary, the server waits for the form (and, once per server start, its code)
// before it sends the page. In the browser, the page waits for this small file before it
// becomes interactive. This is also why the code cannot wait until the form is opened: that
// needs a Suspense boundary.
const LeadForm = lazy(() => import('./lead-form').then((module) => ({ default: module.LeadForm })));

export function LeadFormLoader(props: LeadFormProps) {
  return <LeadForm {...props} />;
}
