import type { Metadata } from 'next';

import { OpeningSoonView } from '@/components/launch/opening-soon-view';
import { leadFormSetup, leadFormSetupFor } from '@/lib/leads/config';
import { siteCopyright } from '@/lib/legal/copyright';
import { legalPagesPublished } from '@/lib/legal/page-view';

import { EXAMPLE_BUSINESS } from '../example-business';

export const metadata: Metadata = {
  title: 'Opening soon, with the lead form',
};

/**
 * The opening-soon page with the restaurant lead form on, in builds where the switch is off
 * (CI, previews): e2e, axe and Lighthouse CI (the 170 KB JavaScript budget) check the form on
 * the real page layout here. The business details are fictional and the server action is the
 * real one, which stores nothing while the switch is off. Where the switch is on, this shows
 * the real form, so the consent recorded always matches the consent shown.
 */
export default function OpeningSoonPreviewPage() {
  return (
    <OpeningSoonView
      leadForm={leadFormSetup() ?? leadFormSetupFor(EXAMPLE_BUSINESS)}
      legalLinks={legalPagesPublished()}
      copyright={siteCopyright()}
    />
  );
}
