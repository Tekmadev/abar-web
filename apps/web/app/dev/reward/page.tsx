import type { Metadata } from 'next';

import { RewardScreen } from '@/components/welcome/reward-screen';

import { EXAMPLE_NOW, EXAMPLE_REWARD } from '../example-reward';

export const metadata: Metadata = {
  title: 'Reward, as just claimed',
};

/**
 * A3 as `/rewards/<id>` shows it right after a claim, without signing in: Lighthouse CI (the
 * 170 KB JavaScript budget) and axe check the page here. The reward is fictional.
 */
export default function RewardPreviewPage() {
  return (
    <RewardScreen
      reward={EXAMPLE_REWARD}
      now={EXAMPLE_NOW}
      timeZone="America/Toronto"
      currency="CAD"
      note="new"
      hasEmail={false}
      bannerHidden={false}
    />
  );
}
