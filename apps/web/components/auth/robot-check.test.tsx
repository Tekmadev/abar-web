import { t } from '@tekmadev/abar-shared/copy';
import { act, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppRobotCheck } from './app-robot-check';
import { type RobotCheck, useRobotCheck } from './robot-check';

const env = vi.hoisted(
  (): { publicEnv: { NEXT_PUBLIC_TURNSTILE_SITE_KEY: string | undefined } } => ({
    publicEnv: { NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'test-site' },
  }),
);
vi.mock('@/lib/env/public', () => env);

type Options = Parameters<NonNullable<Window['turnstile']>['render']>[1];

const turnstile = {
  render: vi.fn<(container: HTMLElement, options: Options) => string>(),
  remove: vi.fn<(id: string) => void>(),
};
/** The options of the newest check. */
const options = () => {
  const call = turnstile.render.mock.lastCall;
  if (call === undefined) throw new Error('Turnstile was not asked');
  return call[1];
};
const scripts = () => document.head.querySelectorAll('script[src*="challenges.cloudflare.com"]');
/** The page's script arrives, or fails to. */
const scriptEnds = (event: 'load' | 'error') => {
  for (const script of scripts()) script.dispatchEvent(new Event(event));
};
const settled = () => act(() => vi.advanceTimersByTimeAsync(0));

let check: RobotCheck;
function Form() {
  const robot = useRobotCheck();
  useEffect(() => {
    check = robot;
  });
  return <form>{robot.box}</form>;
}

beforeEach(() => {
  vi.useFakeTimers();
  env.publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY = 'test-site';
  turnstile.render.mockReset().mockReturnValue('widget-1');
  turnstile.remove.mockReset();
  window.turnstile = turnstile;
});
afterEach(() => {
  vi.useRealTimers();
  delete window.turnstile;
  delete window.ReactNativeWebView;
});

describe('the check against robots on a form', () => {
  it('does nothing, and loads nothing, while it is off', async () => {
    env.publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY = undefined;
    const { container } = render(<Form />);
    check.prepare();
    await expect(check.ask()).resolves.toBeUndefined();
    expect(container.querySelector('form')).toBeEmptyDOMElement();
    expect(scripts()).toHaveLength(0);
  });

  it('tries the script again after it did not come', async () => {
    delete window.turnstile;
    render(<Form />);
    const first = check.ask();
    expect(scripts()).toHaveLength(1);
    scriptEnds('error');
    await expect(first).resolves.toBeUndefined();
    expect(scripts()).toHaveLength(0);

    const second = check.ask();
    window.turnstile = turnstile;
    scriptEnds('load');
    await settled();
    options().callback('a-token');
    await expect(second).resolves.toBe('a-token');
  });

  it('gets a token without showing anything, and clears up', async () => {
    render(<Form />);
    const token = check.ask();
    await settled();
    expect(options()).toMatchObject({ sitekey: 'test-site', appearance: 'interaction-only' });
    expect(screen.getByRole('group', { name: t('signIn.robotCheck') })).toHaveClass('size-0');
    options().callback('a-token');
    await expect(token).resolves.toBe('a-token');
    expect(turnstile.remove).toHaveBeenCalledWith('widget-1');
  });

  it('shows the box when Cloudflare is not sure, and then waits for the person', async () => {
    render(<Form />);
    const token = check.ask();
    await settled();
    act(() => {
      options()['before-interactive-callback']();
    });
    const box = screen.getByRole('group', { name: t('signIn.robotCheck') });
    expect(box).not.toHaveClass('size-0');
    expect(box).toHaveFocus();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    await act(async () => {
      options().callback('a-token');
      await token;
    });
    await expect(token).resolves.toBe('a-token');
    expect(box).toHaveClass('size-0');
  });

  it.each(['error-callback', 'timeout-callback', 'unsupported-callback'] as const)(
    'gives no token on %s',
    async (callback) => {
      render(<Form />);
      const token = check.ask();
      await settled();
      options()[callback]();
      await expect(token).resolves.toBeUndefined();
    },
  );

  it('gives up when nothing answers, and when the form goes away', async () => {
    const { unmount } = render(<Form />);
    const silent = check.ask();
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    await expect(silent).resolves.toBeUndefined();

    const left = check.ask();
    await settled();
    unmount();
    await expect(left).resolves.toBeUndefined();
    expect(turnstile.remove).toHaveBeenCalledTimes(2);
  });

  it('takes the small box where the wide one does not fit', async () => {
    render(<Form />);
    void check.ask();
    await settled();
    // jsdom has no layout: every width is 0.
    expect(options().size).toBe('compact');
  });
});

describe('the check against robots for the app', () => {
  const told = () =>
    vi
      .mocked(window.ReactNativeWebView?.postMessage ?? vi.fn())
      .mock.calls.map(([message]) => JSON.parse(message as string) as unknown);

  it('tells the app when to show the page, and the token', async () => {
    window.ReactNativeWebView = { postMessage: vi.fn() };
    render(<AppRobotCheck siteKey="test-site" />);
    await settled();
    options()['before-interactive-callback']();
    options().callback('a-token');
    await settled();
    expect(told()).toEqual([{ robotCheck: 'press' }, { robotCheck: 'token', token: 'a-token' }]);
  });

  it('tells the app when there is no token, but not after the page closed', async () => {
    window.ReactNativeWebView = { postMessage: vi.fn() };
    render(<AppRobotCheck siteKey="test-site" />);
    await settled();
    options()['error-callback']();
    await settled();
    expect(told()).toEqual([{ robotCheck: 'failed' }]);

    window.ReactNativeWebView = { postMessage: vi.fn() };
    const { unmount } = render(<AppRobotCheck siteKey="test-site" />);
    await settled();
    unmount();
    await settled();
    expect(told()).toEqual([]);
  });

  it('runs nothing in an ordinary browser', async () => {
    render(<AppRobotCheck siteKey="test-site" />);
    await settled();
    expect(turnstile.render).not.toHaveBeenCalled();
  });
});
