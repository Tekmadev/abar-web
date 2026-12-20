import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { swatchTheme } from '@/lib/dashboard/setup-flow';
import { fakeSetupWithDetails } from '@/test/setup-fixture';

import { SetupBrand } from './setup-brand';
import { SetupNext } from './setup-next';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const actions = vi.hoisted(() => ({ saveColorAction: vi.fn(), uploadLogoAction: vi.fn() }));
vi.mock('@/lib/dashboard/setup-actions', () => actions);
const pictures = vi.hoisted(() => ({ drawLogo: vi.fn(), storedLogoColor: vi.fn() }));
vi.mock('@/lib/dashboard/logo-picture', () => pictures);
vi.mock('@/lib/env/public', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:3199' },
}));

const RED = '#8C1C2B';
const BLUE = '#0B5FA5';
const HREFS = { setup: '/dashboard/setup', exit: '/dashboard?restaurant=bella-casa' };
const NEXT = '/dashboard/setup?restaurant=bella-casa&step=menu';

beforeEach(() => {
  actions.saveColorAction.mockResolvedValue({ ok: true });
  actions.uploadLogoAction.mockResolvedValue({ ok: true, logoPath: 'bella/logo/new' });
  pictures.drawLogo.mockResolvedValue({ ok: true, picture: new Blob(['png']), color: RED });
  pictures.storedLogoColor.mockResolvedValue(null);
});
afterEach(() => {
  vi.clearAllMocks();
});

const view = (overrides: Parameters<typeof fakeSetupWithDetails>[0] = {}) => {
  const setup = fakeSetupWithDetails(overrides);
  render(<SetupBrand setup={setup} hrefs={HREFS} slug="bella-casa" />);
  return setup;
};
const colors = () => screen.getByRole('radiogroup', { name: tStaff('setup.brand.swatches.label') });
const color = (name: string) => within(colors()).getByRole('radio', { name });
const hex = () => screen.getByRole('textbox', { name: tStaff('setup.brand.hex') });
/** "Continue", and "Looks good, continue" once there is a color. */
const goOn = () => screen.getByRole('button', { name: /continue$/i });
const exit = () => screen.getByRole('button', { name: tStaff('setup.saveAndExit') });
const chooseLogo = () =>
  userEvent.upload(
    screen.getByLabelText(tStaff('setup.brand.logo'), { selector: 'input' }),
    new File(['logo'], 'logo.png', { type: 'image/png' }),
  );
/** The header's color in the phone, which follows the choice. */
const previewTheme = () =>
  screen
    .getByRole('img', { name: /A preview of Bella Casa/ })
    .querySelector<HTMLElement>('[style]')
    ?.style.getPropertyValue('--abar-header-bg');

describe('setting up a restaurant, step 2', () => {
  it("takes the colors from the logo and goes on with the logo's own", async () => {
    const user = userEvent.setup();
    const setup = view();
    expect(screen.getByText(tStaff('setup.brand.colorsStart'))).toBeInTheDocument();
    expect(previewTheme()).toBe(defaultTheme.headerBg);
    await chooseLogo();
    expect(await screen.findByText(tStaff('setup.brand.colorsFromLogo'))).toBeInTheDocument();
    expect(actions.uploadLogoAction.mock.calls[0]?.[0]).toBe(setup.id);
    expect(color('From logo')).toBeChecked();
    expect(previewTheme()).toBe(swatchTheme(RED, 'logo').colors.headerBg);
    expect(screen.getByText(tStaff('setup.brand.checks.button'))).toBeInTheDocument();
    expect(screen.getByText(tStaff('setup.brand.replace'))).toBeInTheDocument();

    await user.click(color('Deeper'));
    expect(previewTheme()).toBe(swatchTheme(RED, 'deeper').colors.headerBg);
    await user.click(goOn());
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith(NEXT);
    });
    expect(actions.saveColorAction).toHaveBeenCalledWith(setup.id, { base: RED, key: 'deeper' });
    expect(track).toHaveBeenCalledWith('setup_logo_uploaded', { has_color: true });
    expect(track).toHaveBeenCalledWith('setup_step_saved', { step: 'brand' });
  });

  it('keeps the default and asks for a color when the logo is white', async () => {
    const user = userEvent.setup();
    const setup = view();
    pictures.drawLogo.mockResolvedValue({ ok: true, picture: new Blob(['png']), color: null });
    await chooseLogo();
    expect(await screen.findByText(tStaff('setup.brand.colorsNeutral'))).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(previewTheme()).toBe(defaultTheme.headerBg);
    expect(hex()).not.toHaveAttribute('placeholder');
    expect(goOn()).toHaveAccessibleName(tStaff('setup.continue'));
    await user.click(goOn());
    expect(hex()).toHaveFocus();
    expect(hex()).toBeInvalid();
    expect(hex()).toHaveAccessibleDescription(tStaff('setup.errors.color'));
    expect(actions.saveColorAction).not.toHaveBeenCalled();

    await user.type(hex(), '0b5fa5');
    expect(hex()).toBeValid();
    expect(color('Your color')).toBeChecked();
    expect(previewTheme()).toBe(swatchTheme(BLUE, 'own').colors.headerBg);
    await user.click(goOn());
    await waitFor(() => {
      expect(actions.saveColorAction).toHaveBeenCalledWith(setup.id, { base: BLUE, key: 'own' });
    });
  });

  it('takes a color from the color picker, and a short code once it is left', async () => {
    const user = userEvent.setup();
    view();
    fireEvent.change(screen.getByLabelText(tStaff('setup.brand.pick')), {
      target: { value: BLUE.toLowerCase() },
    });
    expect(color('Your color')).toBeChecked();
    expect(hex()).toHaveAttribute('placeholder', swatchTheme(BLUE, 'own').colors.primary);
    await user.type(hex(), '#abc');
    expect(previewTheme()).toBe(swatchTheme(BLUE, 'own').colors.headerBg);
    await user.tab();
    expect(previewTheme()).toBe(swatchTheme('#AABBCC', 'own').colors.headerBg);
    await user.clear(hex());
    await user.type(hex(), 'red');
    await user.tab();
    expect(hex()).toHaveAccessibleDescription(tStaff('setup.errors.hex'));
    await user.click(goOn());
    expect(hex()).toHaveFocus();
    expect(actions.saveColorAction).not.toHaveBeenCalled();
  });

  it('keeps a color picked by hand when the logo changes', async () => {
    const user = userEvent.setup();
    view();
    await user.type(hex(), BLUE);
    await chooseLogo();
    await screen.findByRole('radio', { name: 'From logo' });
    expect(color('Your color')).toBeChecked();
    expect(color('From logo')).not.toBeChecked();
  });

  it.each([
    ['not_an_image', tStaff('setup.errors.logoType')],
    ['too_small', tStaff('setup.errors.logoSmall', { min: 128 })],
  ])('sends nothing when the file is %s', async (error, words) => {
    view();
    pictures.drawLogo.mockResolvedValue({ ok: false, error });
    await chooseLogo();
    expect(await screen.findByRole('alert')).toHaveTextContent(words);
    expect(
      screen.getByRole('button', { name: tStaff('setup.brand.upload') }),
    ).toHaveAccessibleDescription(words);
    expect(actions.uploadLogoAction).not.toHaveBeenCalled();
  });

  it.each([
    ['unavailable', tStaff('setup.errors.logoFailed')],
    ['signed_out', tStaff('setup.errors.signedOut')],
    ['not_found', tStaff('setup.errors.notFound')],
  ])('keeps what there was when storing the logo is %s', async (error, words) => {
    view();
    if (error === 'unavailable') actions.uploadLogoAction.mockRejectedValue(new Error('offline'));
    else actions.uploadLogoAction.mockResolvedValue({ ok: false, error });
    await chooseLogo();
    expect(await screen.findByRole('alert')).toHaveTextContent(words);
    expect(screen.getByText(tStaff('setup.brand.colorsStart'))).toBeInTheDocument();
  });

  it.each([
    ['unavailable', tStaff('setup.errors.failed')],
    ['signed_out', tStaff('setup.errors.signedOut')],
    ['not_found', tStaff('setup.errors.notFound')],
  ])('stays when saving the color is %s', async (error, words) => {
    const user = userEvent.setup();
    view();
    await user.type(hex(), BLUE);
    if (error === 'unavailable') actions.saveColorAction.mockRejectedValue(new Error('offline'));
    else actions.saveColorAction.mockResolvedValue({ ok: false, error });
    await user.click(goOn());
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    expect(goOn()).toBeEnabled();
  });

  it('marks the saved color again when the owner comes back', async () => {
    pictures.storedLogoColor.mockResolvedValue(RED);
    view({
      logo_path: 'bella/logo/one',
      theme: { colors: swatchTheme(RED, 'warmer').colors, source: 'owner_pick' },
    });
    await waitFor(() => {
      expect(color('Warmer')).toBeChecked();
    });
    expect(within(colors()).getAllByRole('radio')).toHaveLength(4);
    expect(pictures.storedLogoColor).toHaveBeenCalledWith(
      expect.stringContaining('bella/logo/one/logo.webp'),
    );
  });

  it('shows a saved color that is not one of the logo colors as their own', () => {
    view({ theme: { colors: swatchTheme(BLUE, 'own').colors, source: 'owner_hex' } });
    expect(color('Your color')).toBeChecked();
    expect(previewTheme()).toBe(swatchTheme(BLUE, 'own').colors.headerBg);
  });

  it('leaves without a color, and keeps one that was chosen', async () => {
    const user = userEvent.setup();
    view();
    await user.click(exit());
    expect(router.push).toHaveBeenLastCalledWith(HREFS.exit);
    expect(actions.saveColorAction).not.toHaveBeenCalled();
    await user.type(hex(), BLUE);
    await user.click(screen.getByRole('button', { name: tStaff('setup.back') }));
    await waitFor(() => {
      expect(router.push).toHaveBeenLastCalledWith(
        '/dashboard/setup?restaurant=bella-casa&step=basics',
      );
    });
    expect(actions.saveColorAction).toHaveBeenCalledOnce();
    await user.click(exit());
    await waitFor(() => {
      expect(router.push).toHaveBeenLastCalledWith(HREFS.exit);
    });
    expect(actions.saveColorAction).toHaveBeenCalledTimes(2);
    expect(track).not.toHaveBeenCalled();
  });
});

describe('after step 2', () => {
  it('shows what is done and leads to the menu', () => {
    render(
      <SetupNext
        setup={fakeSetupWithDetails({
          theme: { colors: swatchTheme(RED, 'logo').colors, source: 'owner_pick' },
        })}
        hrefs={{
          dashboard: '/dashboard',
          menu: '/dashboard/menu',
          change: '/dashboard/setup?step=basics',
        }}
      />,
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Bella Casa is ready for its menu' }),
    ).toBeInTheDocument();
    expect(previewTheme()).toBe(swatchTheme(RED, 'logo').colors.headerBg);
    expect(screen.getByRole('link', { name: tStaff('setup.next.menu') })).toHaveAttribute(
      'href',
      '/dashboard/menu',
    );
    expect(screen.getByRole('link', { name: tStaff('setup.exit') })).toHaveAttribute(
      'href',
      '/dashboard',
    );
    expect(screen.getByRole('link', { name: tStaff('setup.next.change') })).toHaveAttribute(
      'href',
      '/dashboard/setup?step=basics',
    );
  });
});
