import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const init = vi.fn();
const posthog = { init, capture: vi.fn(), register: vi.fn() };
vi.mock('posthog-js', () => ({ default: posthog }));

const env = {
  NEXT_PUBLIC_POSTHOG_KEY: undefined as string | undefined,
  NEXT_PUBLIC_POSTHOG_HOST: 'https://us.i.posthog.com',
  NEXT_PUBLIC_ROOT_DOMAIN: 'abar.food',
};
vi.mock('@/lib/env/public', () => ({ publicEnv: env }));

const analytics = { disable: vi.fn(), register: vi.fn(), attach: vi.fn() };
vi.mock('@/lib/analytics/client', () => ({ analytics }));

const { AnalyticsLoader } = await import('./analytics-loader');

afterEach(() => {
  vi.clearAllMocks();
  env.NEXT_PUBLIC_POSTHOG_KEY = undefined;
});

describe('AnalyticsLoader', () => {
  it('turns analytics off when no key is configured', () => {
    render(<AnalyticsLoader />);
    expect(analytics.disable).toHaveBeenCalledOnce();
    expect(init).not.toHaveBeenCalled();
  });

  it('loads PostHog when idle, with privacy settings, and tags the area', async () => {
    env.NEXT_PUBLIC_POSTHOG_KEY = 'phc_test';
    render(<AnalyticsLoader />);
    await vi.waitFor(
      () => {
        expect(analytics.attach).toHaveBeenCalledWith(posthog);
      },
      { timeout: 5000 },
    );
    expect(init).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({
        api_host: 'https://us.i.posthog.com',
        autocapture: false,
        disable_session_recording: true,
        respect_dnt: true,
      }),
    );
    expect(analytics.register).toHaveBeenCalledWith({ area: 'diner' });
  });

  it("never sends the code in a group's link", async () => {
    env.NEXT_PUBLIC_POSTHOG_KEY = 'phc_test';
    render(<AnalyticsLoader />);
    await vi.waitFor(
      () => {
        expect(init).toHaveBeenCalled();
      },
      { timeout: 5000 },
    );
    const options = init.mock.calls[0]?.[1] as { before_send: (event: object) => unknown };
    expect(
      options.before_send({ properties: { $current_url: 'https://abar.food/g/K7M3QP2AK7M3QP2A' } }),
    ).toEqual({ properties: { $current_url: 'https://abar.food/g/-' } });
  });

  it('does not load after unmounting', async () => {
    env.NEXT_PUBLIC_POSTHOG_KEY = 'phc_test';
    const { unmount } = render(<AnalyticsLoader />);
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 2100));
    expect(analytics.attach).not.toHaveBeenCalled();
  });
});
