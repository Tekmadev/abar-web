import { t } from '@tekmadev/abar-shared/copy';
import { tOrderPerks } from '@tekmadev/abar-shared/copy/order-perks';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { signUpWords } from '@/lib/orders/perks';
import { fakeReward } from '@/test/auth-fixture';
import { fakeOrderPerks } from '@/test/order-fixture';

import { AppBanner, type AppBannerText } from './app-banner';
import { RewardView } from './reward-view';
import { WelcomeClaim, type WelcomeClaimProps } from './welcome-claim';
import { WelcomeOffer, type WelcomeOfferView } from './welcome-offer';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const env = vi.hoisted(() => ({ NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co' }));
vi.mock('@/lib/env/public', () => ({ publicEnv: env }));
const actions = vi.hoisted(() => ({
  sendCodeAction: vi.fn(),
  verifyCodeAction: vi.fn(),
  finishClaimAction: vi.fn(),
  signOutToMenuAction: vi.fn(),
}));
vi.mock('@/lib/welcome/actions', () => actions);

afterEach(() => {
  vi.clearAllMocks();
});

describe('the welcome gift on the menu (A1)', () => {
  it('says what a first order brings, with nothing to press', () => {
    const offer: WelcomeOfferView = {
      kind: 'offer',
      title: 'Your first order comes with a gift',
      gift: 'A free tiramisu',
      about: ['Yours on your next visit · Good for 14 days'],
    };
    render(<WelcomeOffer offer={offer} />);
    const card = screen.getByRole('region', { name: offer.title });
    expect(within(card).getByText(offer.gift)).toBeInTheDocument();
    expect(within(card).getByText(offer.about[0] ?? '')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('opens the gift of a diner who has it', () => {
    const href = '/rewards/7d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6';
    render(<WelcomeOffer offer={{ kind: 'held', text: 'Your welcome gift: Tiramisu', href }} />);
    expect(screen.getByRole('link', { name: 'Your welcome gift: Tiramisu' })).toHaveAttribute(
      'href',
      href,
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

const NOBODY = { firstName: '', email: '', birthday: null, emailOnly: false };
const order = { restaurantSlug: 'bella-casa', orderId: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f' };
const PROMO = 'Bella Casa may send me offers and news.';

function claimProps(overrides: Partial<WelcomeClaimProps> = {}): WelcomeClaimProps {
  const start: WelcomeClaimProps['start'] = overrides.start ?? { step: 'phone', defaults: NOBODY };
  return {
    order,
    start,
    googleHref: null,
    googleFailed: false,
    termsParts: [
      { text: 'I agree to the ' },
      { text: 'Terms', href: '/terms' },
      { text: ' and ' },
      { text: 'Privacy Notice', href: '/privacy' },
      { text: '.' },
    ],
    promoText: PROMO,
    words: signUpWords(fakeOrderPerks(), start),
    ...overrides,
  };
}

const getGift = () => screen.getByRole('button', { name: tOrderPerks('getGift') });
const termsBox = () => screen.getByRole('checkbox', { name: /I agree to the/ });
/** What the last action answers when it works: it opens the order's page, so nothing comes back. */
const leaves = () => new Promise<never>(() => undefined);

describe('signing up for what an order gives (A2)', () => {
  it('goes from the number to the code to the details, then claims the order', async () => {
    const user = userEvent.setup();
    actions.sendCodeAction.mockResolvedValue({ ok: true });
    actions.verifyCodeAction.mockResolvedValue({ ok: true, defaults: NOBODY, googleLinked: null });
    actions.finishClaimAction.mockImplementation(leaves);
    render(<WelcomeClaim {...claimProps()} />);
    expect(track).toHaveBeenCalledWith('welcome_claim_started', {
      restaurant: 'bella-casa',
      step: 'phone',
    });

    expect(screen.getByRole('heading', { name: tOrderPerks('signUp.title') })).toBeInTheDocument();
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
      order,
      acceptTerms: false,
      promoConsent: false,
    });

    await screen.findByRole('heading', { name: t('welcome.detailsTitle') });
    expect(screen.getByRole('checkbox', { name: PROMO })).not.toBeChecked();
    await user.type(screen.getByLabelText(t('fields.firstName')), 'Sam');
    await user.type(screen.getByLabelText(t('welcome.email')), 'sam@example.com');
    await user.selectOptions(screen.getByLabelText(t('welcome.birthdayMonth')), '3');
    await user.selectOptions(screen.getByLabelText(t('welcome.birthdayDay')), '9');
    await user.click(termsBox());
    await user.click(getGift());

    expect(actions.finishClaimAction).toHaveBeenCalledWith({
      order,
      promoConsent: false,
      emailOnly: false,
      details: {
        firstName: 'Sam',
        email: 'sam@example.com',
        birthday: { month: 3, day: 9 },
        acceptTerms: true,
      },
    });
    // Busy until the order's page is there, so a second tap sends nothing.
    expect(screen.getByRole('button', { name: t('a11y.loading') })).toBeDisabled();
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

  it('needs a first name, an email and the terms box', async () => {
    render(<WelcomeClaim {...claimProps({ start: { step: 'details', defaults: NOBODY } })} />);
    await userEvent.click(getGift());
    expect(screen.getByText(t('welcome.termsRequired'))).toBeInTheDocument();
    expect(screen.getAllByText(t('errors.required'))).toHaveLength(2);
    await userEvent.type(screen.getByLabelText(t('welcome.email')), 'sam@example');
    await userEvent.click(getGift());
    expect(screen.getByText(t('welcome.emailInvalid'))).toBeInTheDocument();
    expect(actions.finishClaimAction).not.toHaveBeenCalled();
  });

  it('asks an account that has the rest only for an email', async () => {
    actions.finishClaimAction.mockResolvedValue({ ok: false, error: 'unavailable' });
    const defaults = { ...NOBODY, firstName: 'Sam', emailOnly: true };
    render(<WelcomeClaim {...claimProps({ start: { step: 'details', defaults } })} />);
    expect(
      screen.getByRole('heading', { name: tOrderPerks('signUp.emailTitle') }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(t('fields.firstName'))).not.toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await userEvent.type(screen.getByLabelText(t('welcome.email')), 'sam@example.com');
    await userEvent.click(screen.getByRole('checkbox', { name: PROMO }));
    await userEvent.click(getGift());
    expect(actions.finishClaimAction).toHaveBeenCalledWith({
      order,
      promoConsent: true,
      emailOnly: true,
      details: { email: 'sam@example.com' },
    });
    // What went wrong shows above what was typed, which stays.
    expect(await screen.findByText(t('errors.generic'))).toBeInTheDocument();
    expect(screen.getByLabelText(t('welcome.email'))).toHaveValue('sam@example.com');
  });

  it('starts again when the diner was signed out meanwhile', async () => {
    actions.finishClaimAction.mockResolvedValue({ ok: false, error: 'session_expired' });
    const defaults = { ...NOBODY, firstName: 'Sam', email: 'sam@example.com' };
    render(<WelcomeClaim {...claimProps({ start: { step: 'details', defaults } })} />);
    await userEvent.click(termsBox());
    await userEvent.click(getGift());
    expect(await screen.findByText(t('signInError.session_expired'))).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: tOrderPerks('signUp.title') })).toBeInTheDocument();
  });

  it('offers Google', () => {
    render(
      <WelcomeClaim {...claimProps({ googleHref: '/auth/google?next=x', googleFailed: true })} />,
    );
    const google = screen.getByRole('link', { name: t('welcome.google') });
    expect(google).toHaveAttribute('href', '/auth/google?next=x');
    // Google's own four-colour mark, hidden from screen readers (the words name the link).
    const mark = google.querySelector('svg');
    expect(mark).toHaveAttribute('aria-hidden', 'true');
    expect(mark?.querySelectorAll('path')).toHaveLength(4);
    expect(screen.getByText(t('welcome.googleFailed'))).toBeInTheDocument();
  });

  it('asks a Google account only for its number, with the boxes under it', async () => {
    const user = userEvent.setup();
    actions.sendCodeAction.mockResolvedValue({ ok: true });
    actions.verifyCodeAction.mockImplementation(leaves);
    const defaults = { ...NOBODY, firstName: 'Sam', email: 'sam@example.com' };
    const start = { step: 'add_phone' as const, defaults };
    render(<WelcomeClaim {...claimProps({ start, googleHref: '/auth/google?next=x' })} />);
    expect(screen.getByRole('heading', { name: t('welcome.phoneTitle') })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: t('welcome.google') })).not.toBeInTheDocument();
    expect(screen.getByText('From Google: Sam, sam@example.com')).toBeInTheDocument();

    const send = screen.getByRole('button', { name: t('signIn.sendCode') });
    await user.click(send);
    expect(screen.getByText(t('signInError.invalid_phone'))).toBeInTheDocument();
    expect(screen.getByText(t('welcome.termsRequired'))).toBeInTheDocument();
    await user.type(screen.getByLabelText(t('fields.mobileNumber')), '4165550123');
    await user.click(send);
    expect(actions.sendCodeAction).not.toHaveBeenCalled();
    await user.click(termsBox());
    await user.click(screen.getByRole('checkbox', { name: PROMO }));
    await user.click(send);

    await screen.findByRole('heading', { name: t('signIn.codeTitle') });
    await user.keyboard('123456');
    // The code is the last step: it takes the boxes with it.
    expect(actions.verifyCodeAction).toHaveBeenCalledWith(
      expect.objectContaining({ code: '123456', acceptTerms: true, promoConsent: true }),
    );
  });

  it('keeps the boxes when there are details left to ask after all', async () => {
    const user = userEvent.setup();
    actions.sendCodeAction.mockResolvedValue({ ok: true, linking: true });
    const defaults = { ...NOBODY, email: 'sam@example.com' };
    actions.verifyCodeAction.mockResolvedValue({ ok: true, defaults, googleLinked: false });
    const start = { step: 'add_phone' as const, defaults };
    render(<WelcomeClaim {...claimProps({ start })} />);
    await user.type(screen.getByLabelText(t('fields.mobileNumber')), '4165550123');
    await user.click(termsBox());
    await user.click(screen.getByRole('button', { name: t('signIn.sendCode') }));
    await screen.findByRole('heading', { name: t('signIn.codeTitle') });
    await user.keyboard('123456');
    await screen.findByRole('heading', { name: t('welcome.detailsTitle') });
    expect(termsBox()).toBeChecked();
    expect(screen.getByText(t('welcome.googleNotLinked'))).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('welcome_google_linked', {
      restaurant: 'bella-casa',
      linked: false,
    });
  });
});

describe('the reward (A3)', () => {
  const now = new Date('2026-12-15T16:00:00Z');
  const view = (reward = fakeReward()) =>
    render(<RewardView reward={reward} now={now} timeZone="America/Toronto" currency="CAD" />);

  it('shows the code, its QR, the time left and the conditions', () => {
    view();
    expect(screen.getByRole('heading', { name: t('reward.readyTitle') })).toBeInTheDocument();
    expect(screen.getByText('K7M-3QP')).toHaveClass('font-mono');
    expect(
      screen.getByRole('img', {
        name: t('qr.label', { label: 'A free tiramisu' }),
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
    });
  });

  it('says from when a gift for the next visit can be used, without counting its days yet', () => {
    view(fakeReward({ starts_at: '2026-12-16T05:00:00Z' }));
    expect(
      screen.getByText(t('reward.startsOn', { date: 'December 16, 2026' })),
    ).toBeInTheDocument();
    expect(screen.getByText('Expires December 29, 2026')).toBeInTheDocument();
    expect(screen.queryByText('14 days left')).not.toBeInTheDocument();
    // The code is there already: a guest may want to save it.
    expect(screen.getByText('K7M-3QP')).toBeInTheDocument();
  });

  it('hides the code of a used or expired gift', () => {
    const { unmount } = view(
      fakeReward({ status: 'redeemed', redeemed_at: '2026-12-20T23:00:00Z' }),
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

    view(fakeReward({ expires_at: '2026-12-15T15:00:00Z' }));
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
