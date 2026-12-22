import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fakeSetupWithDetails } from '@/test/setup-fixture';

import { SetupBasics } from './setup-basics';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const saveBasicsAction = vi.hoisted(() => vi.fn());
vi.mock('@/lib/dashboard/setup-actions', () => ({ saveBasicsAction }));

afterEach(() => {
  vi.clearAllMocks();
});

const HREFS = { setup: '/dashboard/setup', exit: '/dashboard' };
const NEXT = '/dashboard/setup?restaurant=bella-casa&step=brand';
const view = (setup: Parameters<typeof SetupBasics>[0]['setup'] = null) =>
  render(<SetupBasics setup={setup} hrefs={HREFS} />);
const field = (key: 'name' | 'city' | 'postalCode' | 'googleLink') =>
  screen.getByRole('textbox', { name: new RegExp(`^${tStaff(`setup.basics.${key}`)}`) });
const region = () => screen.getByRole('combobox', { name: tStaff('setup.basics.region') });
const zone = () => screen.getByRole('combobox', { name: tStaff('setup.basics.timezone') });
const day = (name: string) => screen.getByRole('switch', { name: `Open on ${name}` });
const goOn = () => screen.getByRole('button', { name: tStaff('setup.continue') });
const exit = () => screen.getByRole('button', { name: tStaff('setup.saveAndExit') });

describe('setting up a restaurant, step 1', () => {
  it('makes a restaurant of what was typed and goes on to its colors', async () => {
    const user = userEvent.setup();
    saveBasicsAction.mockResolvedValue({ ok: true, slug: 'bella-casa' });
    view();
    expect(
      screen.getByRole('heading', { level: 1, name: 'Set up your restaurant' }),
    ).toBeInTheDocument();
    await user.type(field('name'), 'Bella Casa');
    await user.type(field('city'), 'Vancouver');
    await user.selectOptions(region(), 'British Columbia');
    // The province says what time it is there.
    expect(zone()).toHaveDisplayValue(/Vancouver/);
    await user.type(field('postalCode'), 'v6b1a1');
    await user.click(day('Tuesday'));
    expect(field('postalCode')).toHaveValue('V6B 1A1');
    await user.click(day('Wednesday'));
    await user.click(goOn());
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith(NEXT);
    });
    const [id, requestId, basics] = (saveBasicsAction.mock.calls[0] ?? []) as unknown[];
    expect(id).toBeNull();
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(basics).toMatchObject({
      name: 'Bella Casa',
      city: 'Vancouver',
      region: 'BC',
      postal_code: 'V6B 1A1',
      timezone: 'America/Vancouver',
      hours: [
        { day: 2, open: '11:00', close: '22:00' },
        { day: 3, open: '11:00', close: '22:00' },
      ],
    });
    expect(track.mock.calls).toEqual([
      ['restaurant_created', {}],
      ['setup_step_saved', { step: 'basics' }],
    ]);
  });

  it('says so where Abar takes no orders yet', async () => {
    const user = userEvent.setup();
    view();
    await user.selectOptions(region(), 'Ontario');
    expect(region()).not.toHaveAccessibleDescription();
    expect(screen.getByText(tStaff('setup.basics.hoursHint'))).toBeInTheDocument();
    await user.selectOptions(region(), 'Quebec');
    expect(region()).toHaveAccessibleDescription(tStaff('canada.noOrdersYet'));
    expect(screen.getByText(tStaff('setup.basics.hoursHintNoOrders'))).toBeInTheDocument();
  });

  it('marks everything that is missing, and starts at the first', async () => {
    const user = userEvent.setup();
    view();
    await user.click(goOn());
    expect(field('name')).toHaveFocus();
    expect(field('name')).toHaveAccessibleDescription(/up to 120 characters/);
    expect(field('city')).toBeInvalid();
    expect(region()).toBeInvalid();
    expect(screen.getByText(tStaff('setup.errors.hoursNone'))).toBeInTheDocument();
    expect(saveBasicsAction).not.toHaveBeenCalled();
    // Fixing one takes its message away, and only that.
    await user.type(field('name'), 'B');
    expect(field('name')).toBeValid();
    expect(field('city')).toBeInvalid();
    await user.click(day('Monday'));
    expect(screen.queryByText(tStaff('setup.errors.hoursNone'))).not.toBeInTheDocument();
  });

  it('saves a name alone to come back to later, and nothing at all when nothing is typed', async () => {
    const user = userEvent.setup();
    saveBasicsAction.mockResolvedValue({ ok: true, slug: 'bella-casa' });
    view();
    await user.click(exit());
    expect(router.push).toHaveBeenCalledWith('/dashboard');
    expect(saveBasicsAction).not.toHaveBeenCalled();
    await user.type(field('name'), 'Bella Casa');
    await user.click(exit());
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/dashboard');
    });
    expect(saveBasicsAction).toHaveBeenCalledOnce();
  });

  it('goes on with the same restaurant after a lost answer', async () => {
    const user = userEvent.setup();
    saveBasicsAction.mockRejectedValueOnce(new Error('offline'));
    saveBasicsAction.mockResolvedValue({ ok: true, slug: 'bella-casa' });
    view();
    await user.type(field('name'), 'Bella Casa');
    await user.click(exit());
    const problem = await screen.findByText(tStaff('setup.errors.failed'));
    await waitFor(() => {
      expect(document.activeElement).toContainElement(problem);
    });
    expect(field('name')).toHaveValue('Bella Casa');
    await user.click(exit());
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/dashboard');
    });
    expect(saveBasicsAction.mock.calls[0]?.[1]).toBe(saveBasicsAction.mock.calls[1]?.[1]);
  });

  it.each([
    ['too_many_drafts', /3 restaurants/],
    ['signed_out', tStaff('setup.errors.signedOut')],
    ['not_found', tStaff('setup.errors.notFound')],
    ['invalid', tStaff('setup.errors.check')],
  ])('says what is wrong when the answer is %s', async (error, words) => {
    const user = userEvent.setup();
    saveBasicsAction.mockResolvedValue({ ok: false, error });
    view(fakeSetupWithDetails());
    await user.click(goOn());
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('opens a restaurant with what was saved, and keeps a time zone that is not on the list', async () => {
    const user = userEvent.setup();
    saveBasicsAction.mockResolvedValue({ ok: true, slug: 'bella-casa' });
    const setup = fakeSetupWithDetails({ timezone: 'America/Moncton', phone: '+14165550123' });
    view(setup);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Set up Bella Casa' }),
    ).toBeInTheDocument();
    expect(field('city')).toHaveValue('Toronto');
    expect(region()).toHaveValue('ON');
    expect(day('Tuesday')).toBeChecked();
    expect(day('Monday')).not.toBeChecked();
    expect(zone()).toHaveValue('America/Moncton');
    await user.click(goOn());
    await waitFor(() => {
      expect(saveBasicsAction).toHaveBeenCalledWith(
        setup.id,
        expect.any(String),
        expect.objectContaining({ timezone: 'America/Moncton', phone: '+14165550123' }),
      );
    });
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith(NEXT);
    });
    expect(track).not.toHaveBeenCalledWith('restaurant_created', {});
  });
});

it('changes the details of an open restaurant, and goes back to the settings', async () => {
  const user = userEvent.setup();
  saveBasicsAction.mockResolvedValue({ ok: true, slug: 'bella-casa' });
  const setup = fakeSetupWithDetails();
  render(<SetupBasics setup={setup} hrefs={HREFS} back="/dashboard/settings" />);
  expect(
    screen.getByRole('heading', { level: 1, name: 'Details and opening hours' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: tStaff('setup.continue') })).not.toBeInTheDocument();
  expect(screen.queryByText(/^Step 1/)).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: tStaff('setup.exit') })).toHaveAttribute(
    'href',
    '/dashboard/settings',
  );
  // It stays whole: guests see it already.
  await user.clear(field('city'));
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(field('city')).toBeInvalid();
  expect(saveBasicsAction).not.toHaveBeenCalled();
  await user.type(field('city'), 'Ottawa');
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => {
    expect(router.push).toHaveBeenCalledWith('/dashboard/settings');
  });
  expect(saveBasicsAction.mock.calls[0]?.[0]).toBe(setup.id);
  expect(track).not.toHaveBeenCalled();
});

describe('the opening hours', () => {
  const time = (name: string) => screen.getByLabelText(name);

  it('lets a day close in between, and copies it to the rest of the week', async () => {
    const user = userEvent.setup();
    saveBasicsAction.mockResolvedValue({ ok: true, slug: 'bella-casa' });
    view(fakeSetupWithDetails());
    await user.click(screen.getByRole('button', { name: 'Add more hours on Tuesday' }));
    await user.clear(time('Tuesday closes at'));
    await user.type(time('Tuesday closes at'), '14:30');
    await user.click(goOn());
    expect(
      screen.getByText(tStaff('setup.errors.hoursTimes', { day: 'Tuesday' })),
    ).toBeInTheDocument();
    expect(time('Tuesday opens again at')).toHaveAccessibleDescription(/Tuesday/);
    expect(document.activeElement).toContainElement(time('Tuesday opens again at'));

    await user.type(time('Tuesday opens again at'), '14:00');
    await user.type(time('Tuesday closes again at'), '01:00');
    expect(screen.getByText(tStaff('setup.hours.nextDay'))).toBeInTheDocument();
    await user.click(goOn());
    expect(
      screen.getByText(tStaff('setup.errors.hoursOverlap', { day: 'Tuesday' })),
    ).toBeInTheDocument();

    await user.clear(time('Tuesday opens again at'));
    await user.type(time('Tuesday opens again at'), '17:00');
    await user.click(screen.getByRole('button', { name: "Use Tuesday's hours every day" }));
    expect(day('Sunday')).toBeChecked();
    expect(screen.queryByRole('button', { name: /every day$/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove these hours on Sunday' }));
    await user.click(day('Monday'));
    expect(screen.getAllByText(tStaff('setup.hours.closed'))).toHaveLength(1);
    await user.click(goOn());
    await waitFor(() => {
      expect(saveBasicsAction).toHaveBeenCalledOnce();
    });
    const { hours } = saveBasicsAction.mock.calls[0]?.[2] as { hours: { day: number }[] };
    expect(hours.filter((each) => each.day === 1)).toEqual([]);
    expect(hours.filter((each) => each.day === 0)).toEqual([
      { day: 0, open: '11:00', close: '14:30' },
    ]);
    expect(hours).toHaveLength(11);
  });
});
