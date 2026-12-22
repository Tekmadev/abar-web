import { demoThemes } from '@tekmadev/abar-shared/theme';
import type { Metadata } from 'next';

import { ClaimScreen } from '@/components/welcome/claim-screen';
import { welcomeStart } from '@/lib/welcome/flow';

import { EXAMPLE_ORDER_PERKS, EXAMPLE_REWARD } from '../example-reward';

export const metadata: Metadata = {
  title: 'Sign up',
};

/**
 * A2 as `/r/<slug>/order/<id>/claim` shows it for a fictional order, since a real one needs the
 * guest who placed it: Lighthouse CI (the 200 KB JavaScript budget of a restaurant's pages) and
 * axe check the page here.
 */
export default function ClaimPreviewPage() {
  return (
    <ClaimScreen
      profile={{
        slug: EXAMPLE_REWARD.restaurant_slug,
        name: EXAMPLE_REWARD.restaurant_name,
        logo_path: null,
        currency: 'CAD',
        theme: { colors: demoThemes['bella-casa'].colors, source: 'owner_pick' },
        page_theme: null,
        welcome_offer: {
          id: '00000000-0000-4000-8000-000000000003',
          title: EXAMPLE_REWARD.title,
          reward_description: EXAMPLE_REWARD.reward_description,
          min_spend_cents: 2000,
          dine_in_only: true,
          valid_days: null,
          valid_start_time: null,
          valid_end_time: null,
          expiry_days: 14,
        },
      }}
      orderId="00000000-0000-4000-8000-000000000002"
      perks={EXAMPLE_ORDER_PERKS}
      start={welcomeStart(null, null)}
      googleHref={null}
      googleFailed={false}
    />
  );
}
