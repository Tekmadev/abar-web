import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { RestaurantOpening } from '@tekmadev/abar-shared/schemas';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { swatchTheme } from '@/lib/dashboard/setup-flow';
import { fakeOpening } from '@/test/opening-fixture';
import { fakeSetupWithDetails } from '@/test/setup-fixture';

import { SetupNext } from './setup-next';

const HREFS = {
  dashboard: '/dashboard',
  menu: '/dashboard/menu',
  change: '/dashboard/setup?step=basics',
  offer: '/dashboard/setup?step=offer',
};
const COLORS = swatchTheme('#8C1C2B', 'logo').colors;
const step = (opening: RestaurantOpening | null) => (
  <SetupNext
    setup={fakeSetupWithDetails({ theme: { colors: COLORS, source: 'owner_pick' } })}
    opening={opening}
    hrefs={HREFS}
  />
);
const title = () => screen.getByRole('heading', { level: 1 });
const links = () =>
  Object.fromEntries(
    screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]),
  );

describe('the menu step', () => {
  it('leads to the menu pages, and lets the menu wait', () => {
    const { container } = render(step(fakeOpening()));
    expect(title()).toHaveTextContent('Bella Casa is ready for its menu');
    expect(links()).toMatchObject({
      [tStaff('setup.next.menu')]: HREFS.menu,
      [tStaff('setup.next.later')]: HREFS.offer,
      [tStaff('setup.next.change')]: HREFS.change,
      [tStaff('setup.exit')]: HREFS.dashboard,
    });
    // The phone beside it is in the colors chosen in step 2.
    expect(container.innerHTML).toContain(COLORS.headerBg);
  });

  it('goes back to a menu that is begun', () => {
    render(step(fakeOpening({ has_draft_menu: true })));
    expect(title()).toHaveTextContent(tStaff('setup.next.draftTitle'));
    expect(links()).toMatchObject({
      [tStaff('setup.next.draftMenu')]: HREFS.menu,
      [tStaff('setup.next.later')]: HREFS.offer,
    });
  });

  it('goes on to the gift once a menu is published', () => {
    render(step(fakeOpening({ needs: [] })));
    expect(title()).toHaveTextContent(tStaff('setup.next.doneTitle'));
    expect(links()).toMatchObject({
      [tStaff('setup.continue')]: HREFS.offer,
      [tStaff('setup.next.changeMenu')]: HREFS.menu,
    });
    expect(links()).not.toHaveProperty(tStaff('setup.next.later'));
  });

  it('is the last step while what opening needs cannot be read', () => {
    render(step(null));
    expect(links()).toHaveProperty(tStaff('setup.next.menu'));
    expect(links()).not.toHaveProperty(tStaff('setup.next.later'));
  });
});
