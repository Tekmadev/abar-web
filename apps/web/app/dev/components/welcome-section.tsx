'use client';

// Dev-only gallery section (see gallery.tsx): every state of the welcome gift screens, with
// fictional data. Pressing through the claim here calls the real server actions, so it
// needs the local Supabase stack, as the claim page does.

import { promoConsentText } from '@tekmadev/abar-shared/consent-wordings';
import { t, tPlural } from '@tekmadev/abar-shared/copy';
import type { MyReward } from '@tekmadev/abar-shared/schemas';
import { type ReactNode, useRef } from 'react';

import { AppBanner } from '@/components/welcome/app-banner';
import { EmailAskView } from '@/components/welcome/email-ask';
import { RewardView } from '@/components/welcome/reward-view';
import {
  WelcomeClaim,
  type WelcomeClaimProps,
  WelcomeCodeStep,
} from '@/components/welcome/welcome-claim';
import { WelcomeOffer, type WelcomeOfferView } from '@/components/welcome/welcome-offer';
import { withLinks } from '@/lib/linked-text';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/routing/prelaunch';
import type { EmailState } from '@/lib/welcome/flow';
import { appBannerText, emailAskText } from '@/lib/welcome/text';

import { EXAMPLE_NOW, EXAMPLE_REWARD } from '../example-reward';

const RESTAURANT = { slug: 'bella-casa', name: 'Bella Casa' };

const OFFER: WelcomeOfferView = {
  gift: 'A free tiramisu with your first meal.',
  rules: ['When you spend $20 or more', 'Dine-in only'],
  validFor: tPlural('welcome.validFor', 14),
  claimHref: '/r/bella-casa/welcome',
  rewardHref: null,
};

const NOW = EXAMPLE_NOW;
const REWARD = EXAMPLE_REWARD;

const REWARD_STATES: {
  id: string;
  label: string;
  reward: MyReward;
  note: 'new' | 'again' | null;
  googleLinked?: boolean;
}[] = [
  { id: 'new', label: 'Just claimed', reward: REWARD, note: 'new' },
  { id: 'again', label: 'Claimed before', reward: REWARD, note: 'again' },
  {
    id: 'google-linked',
    label: 'Claimed before, Google just connected',
    reward: REWARD,
    note: 'again',
    googleLinked: true,
  },
  {
    id: 'google-not-linked',
    label: 'Claimed before, Google could not be connected',
    reward: REWARD,
    note: 'again',
    googleLinked: false,
  },
  {
    id: 'last-day',
    label: 'Last day, hours left',
    reward: { ...REWARD, expires_at: '2026-12-16T01:00:00Z' },
    note: null,
  },
  {
    id: 'redeemed',
    label: 'Used',
    reward: { ...REWARD, status: 'redeemed', redeemed_at: '2026-12-14T23:00:00Z' },
    note: null,
  },
  {
    id: 'expired',
    label: 'Expired',
    reward: { ...REWARD, expires_at: '2026-12-15T12:00:00Z' },
    note: null,
  },
  { id: 'void', label: 'Cancelled', reward: { ...REWARD, status: 'void' }, note: null },
];

const EMAIL_STATES: { id: string; label: string; state: EmailState; pending?: boolean }[] = [
  { id: 'idle', label: 'asked', state: { status: 'idle' } },
  { id: 'saving', label: 'saving', state: { status: 'idle' }, pending: true },
  {
    id: 'invalid',
    label: 'not an email address',
    state: { status: 'failed', error: 'invalid', email: 'sam@example' },
  },
  {
    id: 'unavailable',
    label: 'could not be saved',
    state: { status: 'failed', error: 'unavailable', email: 'sam@example.com' },
  },
  { id: 'saved', label: 'saved', state: { status: 'saved', email: 'sam@example.com' } },
];

function claimProps(start: WelcomeClaimProps['start']): WelcomeClaimProps {
  return {
    restaurant: RESTAURANT,
    start,
    googleHref: null,
    googleFailed: false,
    termsParts: withLinks((marks) => t('welcome.acceptTerms.label', marks), {
      terms: { text: t('welcome.acceptTerms.terms'), href: TERMS_PATH },
      privacy: { text: t('welcome.acceptTerms.privacy'), href: PRIVACY_PATH },
    }),
    promoText: promoConsentText(RESTAURANT.name),
  };
}

const SIGNED_OUT = { firstName: '', birthday: null };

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
      restaurant={RESTAURANT.slug}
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
        The menu&apos;s offer card and app bar, the claim steps and the reward, with a fictional
        restaurant and diner.
      </p>
      <State id="app-banner" label="Get the app bar (Get opens the coming-soon sheet)">
        <AppBanner text={appBannerText()} />
      </State>
      <State id="offer" label="Offer on the menu (Maybe later folds it)">
        <WelcomeOffer offer={OFFER} restaurant={RESTAURANT.slug} />
      </State>
      <State id="offer-claimed" label="Offer when the diner already has it">
        <WelcomeOffer
          offer={{ ...OFFER, rewardHref: `/rewards/${REWARD.id}` }}
          restaurant={RESTAURANT.slug}
        />
      </State>
      <State id="claim-phone" label="Claim: phone number, with Google, after Google failed">
        <WelcomeClaim
          {...claimProps({ step: 'phone', defaults: SIGNED_OUT, signedInAs: null })}
          googleHref="/auth/google?next=%2Fr%2Fbella-casa%2Fwelcome"
          googleFailed
        />
      </State>
      <State id="claim-add-phone" label="Claim: adding a number to a Google account">
        <WelcomeClaim
          {...claimProps({
            step: 'add_phone',
            defaults: { firstName: 'Sam', birthday: null },
            signedInAs: 'Sam',
          })}
        />
      </State>
      <State id="claim-code" label="Claim: the texted code">
        <CodeStepPreview />
      </State>
      <State
        id="claim-code-link"
        label="Claim: the texted code after Google, when the number already has an account"
      >
        <CodeStepPreview linking />
      </State>
      <State id="claim-details" label="Claim: details and the two boxes">
        <WelcomeClaim
          {...claimProps({
            step: 'details',
            defaults: { firstName: 'Sam', birthday: null },
            signedInAs: 'Sam',
          })}
        />
      </State>
      {EMAIL_STATES.map(({ id, label, state, pending }) => (
        <State key={id} id={`email-${id}`} label={`Email under a new gift: ${label}`}>
          <EmailAskView text={emailAskText()} state={state} pending={pending} />
        </State>
      ))}
      {REWARD_STATES.map(({ id, label, reward, note, googleLinked }) => (
        <State key={id} id={`reward-${id}`} label={`Reward: ${label}`}>
          <RewardView
            reward={reward}
            now={NOW}
            timeZone="America/Toronto"
            currency="CAD"
            note={note}
            googleLinked={googleLinked}
          />
        </State>
      ))}
    </Section>
  );
}
