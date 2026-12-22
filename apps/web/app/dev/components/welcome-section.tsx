'use client';

// Dev-only gallery section (see gallery.tsx): every state of the welcome gift screens, with
// fictional data. Pressing through the sign-up here calls the real server actions, so it
// needs the local Supabase stack, as the claim page does.

import { tOrderPerks } from '@tekmadev/abar-shared/copy/order-perks';
import type { MyReward } from '@tekmadev/abar-shared/schemas';
import { type ReactNode, useRef } from 'react';

import { OrderPerks, type OrderPerksProps } from '@/components/diner/order-perks';
import { AppBanner } from '@/components/welcome/app-banner';
import { RewardView } from '@/components/welcome/reward-view';
import {
  WelcomeClaim,
  type WelcomeClaimProps,
  WelcomeCodeStep,
} from '@/components/welcome/welcome-claim';
import { WelcomeOffer, type WelcomeOfferView } from '@/components/welcome/welcome-offer';
import { signUpWords } from '@/lib/orders/perks';
import { appBannerText, signUpBoxes } from '@/lib/welcome/text';

import { EXAMPLE_NOW, EXAMPLE_ORDER_PERKS, EXAMPLE_REWARD } from '../example-reward';

const ORDER = { restaurantSlug: 'bella-casa', orderId: '00000000-0000-4000-8000-000000000002' };

const OFFERS: { id: string; label: string; offer: WelcomeOfferView }[] = [
  {
    id: 'offer',
    label: 'The gift on the menu',
    offer: {
      kind: 'offer',
      title: tOrderPerks('gift.menu'),
      gift: 'A free tiramisu',
      about: ['Yours on your next visit · When you spend $20 or more · Good for 14 days'],
    },
  },
  {
    id: 'offer-no-orders',
    label: 'The gift on the menu of a restaurant that takes no orders',
    offer: {
      kind: 'offer',
      title: tOrderPerks('gift.menuNoOrders'),
      gift: 'A free tiramisu',
      about: [tOrderPerks('gift.noOrdersBody'), 'When you spend $20 or more · Good for 14 days'],
    },
  },
  {
    id: 'offer-held',
    label: 'The menu when the diner has the gift',
    offer: {
      kind: 'held',
      text: tOrderPerks('gift.menuBar', { gift: 'A free tiramisu' }),
      href: `/rewards/${EXAMPLE_REWARD.id}`,
    },
  },
];

const { gift: GIFT, points: POINTS } = EXAMPLE_ORDER_PERKS;

type PerksState = Omit<OrderPerksProps, 'restaurant' | 'orderId' | 'giftOnOffer'>;
const PERKS_STATES: ({ id: string; label: string } & PerksState)[] = [
  { id: 'sign-up', label: 'ordered without an account', perks: EXAMPLE_ORDER_PERKS },
  {
    id: 'email',
    label: 'an account without an email',
    perks: { ...EXAMPLE_ORDER_PERKS, needs: 'email' },
  },
  {
    id: 'claim',
    label: 'an account by now, and the last try failed',
    perks: { ...EXAMPLE_ORDER_PERKS, needs: 'claim' },
    claim: 'failed',
  },
  {
    id: 'points-only',
    label: 'points, without a gift',
    perks: { ...EXAMPLE_ORDER_PERKS, gift: null },
  },
  {
    id: 'coming',
    label: 'signed up, Google just connected',
    perks: {
      needs: null,
      gift: GIFT && { ...GIFT, state: 'coming' },
      points: POINTS && { ...POINTS, state: 'coming' },
    },
    claim: 'claimed',
    googleLinked: true,
  },
  {
    id: 'given',
    label: 'both given',
    perks: {
      needs: null,
      gift: GIFT && { ...GIFT, state: 'given', reward_id: EXAMPLE_REWARD.id },
      points: POINTS && { ...POINTS, state: 'given', points_balance: 245 },
    },
  },
  {
    id: 'billed',
    label: 'the number had the gift before, and the bill gave the points',
    perks: {
      needs: null,
      gift: null,
      points: POINTS && { ...POINTS, state: 'billed', points_balance: 490 },
    },
    claim: 'claimed',
    googleLinked: false,
  },
];

const NOW = EXAMPLE_NOW;
const REWARD = EXAMPLE_REWARD;

const REWARD_STATES: { id: string; label: string; reward: MyReward }[] = [
  { id: 'active', label: 'Ready to use', reward: REWARD },
  {
    id: 'next-visit',
    label: 'Just given, for the next visit',
    reward: { ...REWARD, starts_at: '2026-12-16T09:00:00Z' },
  },
  {
    id: 'last-day',
    label: 'Last day, hours left',
    reward: { ...REWARD, expires_at: '2026-12-16T01:00:00Z' },
  },
  {
    id: 'redeemed',
    label: 'Used',
    reward: { ...REWARD, status: 'redeemed', redeemed_at: '2026-12-14T23:00:00Z' },
  },
  {
    id: 'expired',
    label: 'Expired',
    reward: { ...REWARD, expires_at: '2026-12-15T12:00:00Z' },
  },
  { id: 'void', label: 'Cancelled', reward: { ...REWARD, status: 'void' } },
];

const NOBODY = { firstName: '', email: '', birthday: null, emailOnly: false };
const SAM = { ...NOBODY, firstName: 'Sam', email: 'sam@example.com' };

function claimProps(start: WelcomeClaimProps['start']): WelcomeClaimProps {
  return {
    order: ORDER,
    start,
    googleHref: null,
    googleFailed: false,
    ...signUpBoxes('Bella Casa'),
    words: signUpWords(EXAMPLE_ORDER_PERKS, start),
  };
}

function State({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div data-testid={`welcome-${id}`} className="flex flex-col gap-2">
      <p className="text-caption text-muted">{label}</p>
      <div className="rounded-card bg-bg p-4 ring-line">{children}</div>
    </div>
  );
}

function CodeStepPreview({ linking = false }: { linking?: boolean }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  return (
    <WelcomeCodeStep
      headingRef={headingRef}
      phone="+14165550123"
      digits="4165550123"
      addPhone={linking}
      linking={linking}
      order={ORDER}
      acceptTerms={linking}
      promoConsent={false}
      words={signUpWords(EXAMPLE_ORDER_PERKS, { step: 'phone', defaults: NOBODY })}
      onBack={() => undefined}
      onVerified={() => undefined}
      focusOnShow={false}
    />
  );
}

export function WelcomeSection({
  Section,
}: {
  Section: (props: { id: string; title: string; children: ReactNode }) => ReactNode;
}) {
  return (
    <Section id="welcome" title="Welcome gift">
      <p className="text-body text-muted">
        The menu&apos;s card and app bar, what an order&apos;s page says about its gift and points,
        the sign-up behind it and the reward, with a fictional restaurant and diner.
      </p>
      <State id="app-banner" label="Get the app bar (Get opens the coming-soon sheet)">
        <AppBanner text={appBannerText()} />
      </State>
      {OFFERS.map(({ id, label, offer }) => (
        <State key={id} id={id} label={label}>
          <WelcomeOffer offer={offer} />
        </State>
      ))}
      {PERKS_STATES.map(({ id, label, ...state }) => (
        <State key={id} id={`perks-${id}`} label={`On the order's page: ${label}`}>
          <div className="flex flex-col gap-4">
            <OrderPerks
              restaurant={ORDER.restaurantSlug}
              orderId={ORDER.orderId}
              giftOnOffer
              {...state}
            />
          </div>
        </State>
      ))}
      <State id="claim-phone" label="Sign-up: phone number, with Google, after Google failed">
        <WelcomeClaim
          {...claimProps({ step: 'phone', defaults: NOBODY })}
          googleHref="/auth/google?next=%2Fr%2Fbella-casa"
          googleFailed
        />
      </State>
      <State id="claim-add-phone" label="Sign-up: only the number is left after Google">
        <WelcomeClaim {...claimProps({ step: 'add_phone', defaults: SAM })} />
      </State>
      <State id="claim-code" label="Sign-up: the texted code">
        <CodeStepPreview />
      </State>
      <State
        id="claim-code-link"
        label="Sign-up: the texted code after Google, when the number already has an account"
      >
        <CodeStepPreview linking />
      </State>
      <State id="claim-details" label="Sign-up: details and the two boxes">
        <WelcomeClaim {...claimProps({ step: 'details', defaults: NOBODY })} />
      </State>
      <State id="claim-email" label="Sign-up: only an email is left">
        <WelcomeClaim
          {...claimProps({
            step: 'details',
            defaults: { ...NOBODY, firstName: 'Sam', emailOnly: true },
          })}
        />
      </State>
      {REWARD_STATES.map(({ id, label, reward }) => (
        <State key={id} id={`reward-${id}`} label={`Reward: ${label}`}>
          <RewardView reward={reward} now={NOW} timeZone="America/Toronto" currency="CAD" />
        </State>
      ))}
    </Section>
  );
}
