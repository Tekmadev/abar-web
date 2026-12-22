import { t } from '@tekmadev/abar-shared/copy';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeReward } from '@/test/auth-fixture';

import { AppBanner, type AppBannerText } from './app-banner';
import { RewardView } from './reward-view';
import { WelcomeClaim, type WelcomeClaimProps } from './welcome-claim';
import { WelcomeOffer, type WelcomeOfferView } from './welcome-offer';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const env = vi.hoisted(() => ({ NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co' }));
vi.mock('@/lib/env/public', () => ({ publicEnv: env }));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const actions = vi.hoisted(() => ({
  sendCodeAction: vi.fn(),
  verifyCodeAction: vi.fn(),
  finishClaimAction: vi.fn(),
  signOutAction: vi.fn(() => Promise.resolve()),
  signOutToMenuAction: vi.fn(),
  saveEmailAction: vi.fn(),
}));
vi.mock('@/lib/welcome/actions', () => actions);

afterEach(() => {
  vi.clearAllMocks();
});

const offer: WelcomeOfferView = {
  gift: 'A free tiramisu with your first meal.',
  rules: ['When you spend $20 or more', 'Dine-in only'],
  validFor: 'Use it within 14 days of claiming it.',
  claimHref: '/r/bella-casa/welcome',
  rewardHref: null,
};

describe('the welcome offer on the menu (A1)', () => {
  it('shows the gift and its conditions, and leads to the claim', async () => {
    render(<WelcomeOffer offer={offer} restaurant="bella-casa" />);
    const card = screen.getByRole('region', { name: t('welcome.offerTitle') });
    expect(within(card).getByText(offer.gift)).toBeInTheDocument();
    for (const text of [...offer.rules, offer.validFor]) expect(card).toHaveTextContent(text);
    const claim = screen.getByRole('link', { name: t('welcome.claim') });
    expect(claim).toHaveAttribute('href', '/r/bella-casa/welcome');
    // jsdom cannot open another page: stay here, the click is what counts.
    claim.addEventListener('click', (event) => {
      event.preventDefault();
    });
    await userEvent.click(claim);
    expect(track).toHaveBeenCalledWith('welcome_claim_started', { restaurant: 'bella-casa' });
  });

  it('folds into a bar with "Maybe later"', async () => {
    render(<WelcomeOffer offer={offer} restaurant="bella-casa" />);
    await userEvent.click(screen.getByRole('button', { name: t('common.maybeLater') }));
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: t('welcome.menuBar', { gift: offer.gift }) }),
    ).toHaveAttribute('href', '/r/bella-casa/welcome');
  });

  it('opens the reward of a diner who already has the gift', () => {
    const rewardHref = '/rewards/7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6';
    render(<WelcomeOffer offer={{ ...offer, rewardHref }} restaurant="bella-casa" />);
    expect(screen.queryByRole('link', { name: t('welcome.claim') })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Your welcome gift/ })).toHaveAttribute(
      'href',
      rewardHref,
    );
  });
});

const bannerText: AppBannerText = {
  text: t('appBanner.text'),
  cta: t('appBanner.cta'),
  dismiss: t('appBanner.dismiss'),
  soon: { title: t('appSoon.title'), body: t('appSoon.body'), done: t('common.done') },
};

describe('the "Get the app" bar (A10)', () => {
  beforeEach(() => {
    document.cookie = 'abar_app_banner=; Max-Age=0; Path=/';
  });

  it('says the app is coming soon', async () => {
    render(<AppBanner text={bannerText} />);
    await userEvent.click(screen.getByRole('button', { name: t('appBanner.cta') }));
    const sheet = await screen.findByRole('dialog', { name: t('appSoon.title') });
    expect(within(sheet).getByText(t('appSoon.body'))).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('app_banner_opened', { place: 'banner' });
  });

  it('hides for 7 days when dismissed', async () => {
    render(<AppBanner text={bannerText} />);
    await userEvent.click(screen.getByRole('button', { name: t('appBanner.dismiss') }));
    expect(screen.queryByText(t('appBanner.text'))).not.toBeInTheDocument();
    expect(document.cookie).toContain('abar_app_banner=1');
    expect(track).toHaveBeenCalledWith('app_banner_dismissed', {});
  });
});

function claimProps(overrides: Partial<WelcomeClaimProps> = {}): WelcomeClaimProps {
  return {
    restaurant: { slug: 'bella-casa', name: 'Bella Casa' },
    start: {
      step: 'phone',
      defaults: { firstName: '', birthday: null },
      signedInAs: null,
    },
    googleHref: null,
    googleFailed: false,
    termsParts: [
      { text: 'I agree to the ' },
      { text: 'Terms', href: '/terms' },
      { text: ' and ' },
      { text: 'Privacy Notice', href: '/privacy' },
      { text: '.' },
    ],
    promoText: 'Bella Casa may send me offers and news.',
    ...overrides,
  };
}

describe('signing up for the gift (A2)', () => {
  it('goes from the number to the code to the details, then opens the reward', async () => {
    const user = userEvent.setup();
    actions.sendCodeAction.mockResolvedValue({ ok: true });
    actions.verifyCodeAction.mockResolvedValue({
      ok: true,
      defaults: { firstName: 'Sam', birthday: null },
    });
    actions.finishClaimAction.mockResolvedValue({
      ok: true,
      rewardPath: '/rewards/7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6?new=1',
      isNew: true,
    });
    render(<WelcomeClaim {...claimProps()} />);

    expect(screen.getByRole('heading', { name: t('welcome.signUpTitle') })).toBeInTheDocument();
    await user.type(screen.getByLabelText(t('fields.mobileNumber')), '4165550123');
    await user.click(screen.getByRole('button', { name: t('signIn.sendCode') }));
    expect(actions.sendCodeAction).toHaveBeenCalledWith({ phone: '+14165550123' });

    await screen.findByRole('heading', { name: t('signIn.codeTitle') });
    expect(screen.getByLabelText(t('fields.code'))).toHaveFocus();
    expect(screen.getByText(/\(416\) 555-0123/)).toBeInTheDocument();
    await user.keyboard('123456');
    expect(actions.verifyCodeAction).toHaveBeenCalledWith({
      phone: '+14165550123',
      code: '123456',
    });

    await screen.findByRole('heading', { name: t('welcome.detailsTitle') });
    expect(screen.getByLabelText(t('fields.firstName'))).toHaveValue('Sam');
    const promo = screen.getByRole('checkbox', { name: 'Bella Casa may send me offers and news.' });
    expect(promo).not.toBeChecked();
    // The gift needs no email: that is asked for once it is there.
    expect(screen.queryByLabelText(t('welcome.email'))).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(t('welcome.birthdayMonth')), '3');
    await user.selectOptions(screen.getByLabelText(t('welcome.birthdayDay')), '9');
    await user.click(screen.getByRole('checkbox', { name: /I agree to the/ }));
    await user.click(screen.getByRole('button', { name: t('welcome.getReward') }));

    expect(actions.finishClaimAction).toHaveBeenCalledWith({
      restaurantSlug: 'bella-casa',
      promoConsent: false,
      details: {
        firstName: 'Sam',
        birthday: { month: 3, day: 9 },
        acceptTerms: true,
      },
    });
    expect(push).toHaveBeenCalledWith('/rewards/7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6?new=1');
    expect(track).toHaveBeenCalledWith('welcome_claimed', {
      restaurant: 'bella-casa',
      result: 'claimed',
      promo: false,
    });
  });

  it('says why a code was not sent', async () => {
    actions.sendCodeAction.mockResolvedValue({ ok: false, error: 'too_many_attempts' });
    render(<WelcomeClaim {...claimProps()} />);
    await userEvent.type(screen.getByLabelText(t('fields.mobileNumber')), '4165550123');
    await userEvent.click(screen.getByRole('button', { name: t('signIn.sendCode') }));
    expect(await screen.findByText(t('signInError.too_many_attempts'))).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('welcome_failed', {
      restaurant: 'bella-casa',
      step: 'send_code',
      error: 'too_many_attempts',
    });
  });

  it('asks for a whole number before sending anything', async () => {
    render(<WelcomeClaim {...claimProps()} />);
    await userEvent.type(screen.getByLabelText(t('fields.mobileNumber')), '41655');
    await userEvent.click(screen.getByRole('button', { name: t('signIn.sendCode') }));
    expect(screen.getByText(t('signInError.invalid_phone'))).toBeInTheDocument();
    expect(actions.sendCodeAction).not.toHaveBeenCalled();
  });

  it('needs the terms box and a first name', async () => {
    const start = {
      step: 'details' as const,
      defaults: { firstName: '', birthday: null },
      signedInAs: 'Sam',
    };
    render(<WelcomeClaim {...claimProps({ start })} />);
    await userEvent.click(screen.getByRole('button', { name: t('welcome.getReward') }));
    expect(screen.getByText(t('welcome.termsRequired'))).toBeInTheDocument();
    expect(screen.getByText(t('errors.required'))).toBeInTheDocument();
    expect(actions.finishClaimAction).not.toHaveBeenCalled();
  });

  it('says why there is no gift', async () => {
    actions.finishClaimAction.mockResolvedValue({
      ok: false,
      error: 'claimed_on_another_account',
    });
    const start = {
      step: 'details' as const,
      defaults: { firstName: 'Sam', birthday: null },
      signedInAs: 'Sam',
    };
    render(<WelcomeClaim {...claimProps({ start })} />);
    await userEvent.click(screen.getByRole('checkbox', { name: /I agree to the/ }));
    await userEvent.click(screen.getByRole('button', { name: t('welcome.getReward') }));
    expect(
      await screen.findByText(t('welcome.results.claimed_on_another_account')),
    ).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it('offers Google, and asks a Google account for its number', async () => {
    const { unmount } = render(
      <WelcomeClaim {...claimProps({ googleHref: '/auth/google?next=x', googleFailed: true })} />,
    );
    const google = screen.getByRole('link', { name: t('welcome.google') });
    expect(google).toHaveAttribute('href', '/auth/google?next=x');
    // Google's own four-colour mark, hidden from screen readers (the words name the link).
    const mark = google.querySelector('svg');
    expect(mark).toHaveAttribute('aria-hidden', 'true');
    expect(mark?.querySelectorAll('path')).toHaveLength(4);
    expect(screen.getByText(t('welcome.googleFailed'))).toBeInTheDocument();
    unmount();

    const start = {
      step: 'add_phone' as const,
      defaults: { firstName: 'Sam', birthday: null },
      signedInAs: 'Sam',
    };
    render(<WelcomeClaim {...claimProps({ start, googleHref: '/auth/google?next=x' })} />);
    expect(screen.getByRole('heading', { name: t('welcome.phoneTitle') })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: t('welcome.google') })).not.toBeInTheDocument();
    expect(screen.getByText(t('welcome.signedInAs', { name: 'Sam' }))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Sign out/ }));
    expect(actions.signOutAction).toHaveBeenCalled();
    expect(
      await screen.findByRole('heading', { name: t('welcome.signUpTitle') }),
    ).toBeInTheDocument();
  });
});

describe('the reward (A3)', () => {
  const now = new Date('2026-12-15T16:00:00Z');
  const view = (reward = fakeReward(), note: 'new' | 'again' | null = 'new', hasEmail?: boolean) =>
    render(
      <RewardView
        reward={reward}
        now={now}
        timeZone="America/Toronto"
        currency="CAD"
        note={note}
        hasEmail={hasEmail}
      />,
    );

  it('shows the code, its QR, the time left and the conditions', () => {
    view();
    expect(screen.getByRole('heading', { name: t('reward.readyTitle') })).toBeInTheDocument();
    expect(screen.getByText('K7M-3QP')).toHaveClass('font-mono');
    expect(
      screen.getByRole('img', {
        name: t('qr.label', { label: 'A free tiramisu with your first meal.' }),
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('14 days left')).toBeInTheDocument();
    expect(screen.getByText('Expires December 29, 2026')).toBeInTheDocument();
    expect(screen.getByText(t('reward.forName', { name: 'Sam' }))).toBeInTheDocument();
    expect(screen.getByText('When you spend $20 or more')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t('reward.seeMenu') })).toHaveAttribute(
      'href',
      '/r/bella-casa',
    );
    expect(screen.getByRole('button', { name: t('reward.saveToApp') })).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('reward_viewed', {
      restaurant: 'bella-casa',
      status: 'active',
      fresh: true,
    });
  });

  const emailField = () => screen.queryByLabelText(t('reward.email.label'));

  it('asks for an email under a new gift, and saves the one given', async () => {
    const user = userEvent.setup();
    view(fakeReward(), 'new', false);
    expect(emailField()).toHaveAccessibleDescription(t('welcome.emailHint'));

    actions.saveEmailAction.mockResolvedValueOnce({
      status: 'failed',
      error: 'invalid',
      email: 'sam@example',
    });
    await user.type(screen.getByLabelText(t('reward.email.label')), 'sam@example');
    await user.click(screen.getByRole('button', { name: t('common.save') }));
    expect(await screen.findByText(t('welcome.emailInvalid'))).toBeInTheDocument();
    // What was typed stays, and the field is ready to be put right.
    expect(emailField()).toHaveValue('sam@example');
    expect(emailField()).toHaveFocus();
    expect(emailField()).toBeInvalid();

    actions.saveEmailAction.mockResolvedValueOnce({ status: 'saved', email: 'sam@example.com' });
    await user.type(screen.getByLabelText(t('reward.email.label')), '.com');
    await user.click(screen.getByRole('button', { name: t('common.save') }));
    const saved = await screen.findByText(t('reward.email.saved', { email: 'sam@example.com' }));
    expect(saved.closest('[role="status"]')).toHaveFocus();
    expect(emailField()).not.toBeInTheDocument();
    const sent = actions.saveEmailAction.mock.lastCall?.[1] as FormData;
    expect(sent.get('email')).toBe('sam@example.com');
    expect(track).toHaveBeenCalledWith('welcome_email_saved', { restaurant: 'bella-casa' });
  });

  it('asks nothing when the account has an email, or it is not known', () => {
    for (const [note, hasEmail] of [
      ['new', true],
      ['new', undefined],
      ['again', false],
      [null, false],
    ] as const) {
      const { unmount } = view(fakeReward(), note, hasEmail);
      expect(emailField()).not.toBeInTheDocument();
      unmount();
    }
  });

  it('says when the diner already had it', () => {
    view(fakeReward(), 'again');
    expect(screen.getByRole('heading', { name: t('reward.alreadyTitle') })).toBeInTheDocument();
  });

  it('hides the code of a used or expired gift', () => {
    const { unmount } = view(
      fakeReward({ status: 'redeemed', redeemed_at: '2026-12-20T23:00:00Z' }),
      null,
    );
    expect(
      screen.getByText(t('reward.redeemed', { date: 'December 20, 2026' })),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: t('reward.ended.redeemed') }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByText('K7M-3QP')).not.toBeInTheDocument();
    unmount();

    view(fakeReward({ expires_at: '2026-12-15T15:00:00Z' }), null);
    expect(
      screen.getByText(t('reward.expired', { date: 'December 15, 2026' })),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t('reward.saveToApp') })).not.toBeInTheDocument();
  });

  it('says the app is coming when asked to save the gift there', async () => {
    view();
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: t('reward.saveToApp') }));
    });
    expect(await screen.findByRole('dialog', { name: t('appSoon.title') })).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('app_banner_opened', { place: 'reward' });
  });
});
