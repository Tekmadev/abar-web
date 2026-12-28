/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/env/server', () => ({ serverEnv: { SUPABASE_SECRET_KEY: 'sb_secret_fake' } }));
vi.mock('@/lib/env/public', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: 'https://exampleprodref.supabase.co/' },
}));
const reportServerError = vi.fn((_error: unknown, _area: string) => Promise.resolve());
vi.mock('@/lib/report-server-error', () => ({ reportServerError }));

const { rewardDeliveries, sendRewardReminders } = await import('./reward-reminders');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** The nth guest's reminder, with as many phones as asked. */
function reminder(n: number, phones = 1, more: Record<string, unknown> = {}) {
  return {
    id: uuid(n),
    kind: 'expiring' as const,
    reward_id: uuid(1000 + n),
    title: 'Welcome to Bella Casa',
    reward_description: 'A free tiramisu',
    points_spent: null,
    restaurant_name: 'Bella Casa',
    timezone: 'America/Toronto',
    expires_at: '2027-01-21T01:00:00+00:00',
    days_left: 7,
    phones: Array.from({ length: phones }, (_, index) => ({
      id: uuid(10_000 * n + index),
      token: `ExponentPushToken[${String(n)}-${String(index)}]`,
    })),
    ...more,
  };
}

interface Call {
  to: string;
  body: unknown;
}
let calls: Call[];
/** What `begin_reward_reminders` answers, one by one; then nothing is left. */
let due: unknown[];
/** What Expo answers about a token. */
let expo: (token: string) => object;
let other: Record<string, () => Response>;
/** How many birthday gifts each call gives, and win-back gifts; then none. */
let gifts: number[];
let winbacks: number[];

beforeEach(() => {
  vi.useFakeTimers();
  reportServerError.mockClear();
  calls = [];
  due = [];
  expo = (token) => ({ status: 'ok', id: `ticket-${token}` });
  other = {};
  gifts = [];
  winbacks = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: { body: string }) => {
      const to = url.split('/').at(-1) ?? '';
      const body = JSON.parse(init.body) as unknown;
      calls.push({ to, body });
      const answer = other[to];
      if (answer !== undefined) return Promise.resolve(answer());
      if (to === 'give_birthday_gifts') return Promise.resolve(Response.json(gifts.shift() ?? 0));
      if (to === 'give_winback_gifts') return Promise.resolve(Response.json(winbacks.shift() ?? 0));
      if (to === 'begin_reward_reminders') return Promise.resolve(Response.json(due.shift() ?? []));
      if (to === 'send') {
        return Promise.resolve(
          Response.json({ data: (body as { to: string }[]).map((push) => expo(push.to)) }),
        );
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function run() {
  const running = sendRewardReminders();
  await vi.runAllTimersAsync();
  return running;
}

/** Every call after the gifts, which come first each time. */
const called = () => calls.map((call) => call.to).filter((to) => !to.startsWith('give_'));
const bodiesOf = (to: string) => calls.filter((call) => call.to === to).map((call) => call.body);
const reported = () => reportServerError.mock.calls.map(([error]) => (error as Error).message);

describe('what a phone shows', () => {
  it('names the reward by what the guest gets, the restaurant and how long is left', () => {
    const [delivery] = rewardDeliveries(reminder(1));
    expect(delivery).toEqual({
      phoneId: uuid(10_000),
      push: {
        to: 'ExponentPushToken[1-0]',
        title: 'Your reward ends in 7 days',
        body: 'A free tiramisu at Bella Casa',
        data: { type: 'reward', reward_id: uuid(1001), reminder: 'expiring' },
        priority: 'default',
        ttl: 18_000,
        channelId: 'rewards',
        sound: 'default',
        interruptionLevel: 'active',
        collapseId: `reward-${uuid(1001)}`,
        tag: `reward-${uuid(1001)}`,
      },
    });
  });

  it("says until when a gift can be used, by the restaurant's calendar", () => {
    const [delivery] = rewardDeliveries(reminder(1, 1, { kind: 'ready' }));
    expect(delivery?.push).toMatchObject({
      title: 'Your gift is ready',
      body: 'A free tiramisu at Bella Casa. Use it by January 20, 2027.',
    });
  });

  it('tells of a birthday gift, which the app opens like any gift that is ready', () => {
    const [delivery] = rewardDeliveries(reminder(1, 1, { kind: 'birthday' }));
    expect(delivery?.push).toMatchObject({
      title: 'A treat for your birthday',
      body: 'A free tiramisu at Bella Casa. Use it by January 20, 2027.',
      data: { type: 'reward', reward_id: uuid(1001), reminder: 'ready' },
    });
  });

  it("tells of a win-back gift on the phone's channel for offers", () => {
    const [delivery] = rewardDeliveries(reminder(1, 1, { kind: 'winback' }));
    expect(delivery?.push).toMatchObject({
      title: 'We miss you at Bella Casa',
      body: 'A free tiramisu, for your next visit. Use it by January 20, 2027.',
      data: { type: 'reward', reward_id: uuid(1001), reminder: 'ready' },
      channelId: 'offers',
    });
  });

  it('names a reward bought with points by its title', () => {
    const [delivery] = rewardDeliveries(
      reminder(1, 1, { title: 'Free espresso', reward_description: '', points_spent: 500 }),
    );
    expect(delivery?.push.body).toBe('Free espresso at Bella Casa');
  });

  it('goes to every phone of the guest', () => {
    expect(rewardDeliveries(reminder(1, 3)).map(({ push }) => push.to)).toEqual([
      'ExponentPushToken[1-0]',
      'ExponentPushToken[1-1]',
      'ExponentPushToken[1-2]',
    ]);
  });
});

describe('the daily run', () => {
  it('ends at once when nobody is to be told', async () => {
    expect(await run()).toBe('done');
    expect(called()).toEqual(['begin_reward_reminders']);
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('gives the gifts first, until none are left', async () => {
    gifts = [200, 3];
    winbacks = [200];
    expect(await run()).toBe('done');
    expect(calls.map((call) => call.to)).toEqual([
      'give_birthday_gifts',
      'give_birthday_gifts',
      'give_winback_gifts',
      'give_winback_gifts',
      'begin_reward_reminders',
    ]);
    expect(bodiesOf('give_birthday_gifts')).toEqual([{ p_limit: 200 }, { p_limit: 200 }]);
    expect(bodiesOf('give_winback_gifts')).toEqual([{ p_limit: 200 }, { p_limit: 200 }]);
  });

  it.each([
    ['give_birthday_gifts', 'give_winback_gifts'],
    ['give_winback_gifts', 'give_birthday_gifts'],
  ])('goes on with the rest when %s fails, which is reported', async (fails, goesOn) => {
    other = { [fails]: () => new Response(null, { status: 500 }) };
    due = [[reminder(1)]];
    expect(await run()).toBe('failed');
    expect(bodiesOf(goesOn)).toHaveLength(1);
    expect(called()).toContain('send');
    expect(reported()).toEqual([`${fails} answered 500`]);
  });

  it.each(['give_birthday_gifts', 'give_winback_gifts'])(
    'gives nothing, and reports nothing, before %s is in the database',
    async (name) => {
      other = { [name]: () => new Response(null, { status: 404 }) };
      expect(await run()).toBe('done');
      expect(called()).toEqual(['begin_reward_reminders']);
      expect(reportServerError).not.toHaveBeenCalled();
    },
  );

  it('sends until none are left, and says which went out', async () => {
    due = [[reminder(1), reminder(2)], [reminder(3)]];
    expect(await run()).toBe('done');
    expect(called()).toEqual([
      'begin_reward_reminders',
      'send',
      'record_push_tickets',
      'finish_reward_reminders',
      'begin_reward_reminders',
      'send',
      'record_push_tickets',
      'finish_reward_reminders',
      'begin_reward_reminders',
    ]);
    expect(bodiesOf('begin_reward_reminders')[0]).toEqual({ p_limit: 50 });
    expect(bodiesOf('finish_reward_reminders')).toEqual([
      { p_sent: [uuid(1), uuid(2)], p_failed: [] },
      { p_sent: [uuid(3)], p_failed: [] },
    ]);
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('counts a guest as told when one of their phones was, and forgets the other', async () => {
    due = [[reminder(1, 2), reminder(2)]];
    expo = (token) =>
      token === 'ExponentPushToken[1-1]'
        ? { status: 'ok', id: 'ticket' }
        : { status: 'error', details: { error: 'DeviceNotRegistered' } };
    expect(await run()).toBe('done');
    expect(bodiesOf('record_push_tickets')).toEqual([
      {
        p_tickets: [{ ticket_id: 'ticket', push_token_id: uuid(10_001) }],
        p_unregistered: [uuid(10_000), uuid(20_000)],
      },
    ]);
    expect(bodiesOf('finish_reward_reminders')).toEqual([
      { p_sent: [uuid(1)], p_failed: [uuid(2)] },
    ]);
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('sends no more at a time than Expo takes', async () => {
    due = [Array.from({ length: 25 }, (_, index) => reminder(index + 1, 10))];
    expect(await run()).toBe('done');
    expect(bodiesOf('send').map((body) => (body as unknown[]).length)).toEqual([100, 100, 50]);
    expect(bodiesOf('finish_reward_reminders')).toMatchObject([{ p_failed: [] }]);
  });

  it('stops when Expo does not answer: what was not sent failed, and it is reported once', async () => {
    due = [Array.from({ length: 25 }, (_, index) => reminder(index + 1, 10)), [reminder(99)]];
    let requests = 0;
    const answer = globalThis.fetch;
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      if (url.endsWith('/send') && (requests += 1) > 1) {
        return Promise.resolve(new Response(null, { status: 503 }));
      }
      return answer(url, init);
    });
    expect(await run()).toBe('failed');
    expect(bodiesOf('begin_reward_reminders')).toHaveLength(1);
    expect(bodiesOf('finish_reward_reminders')).toEqual([
      {
        p_sent: Array.from({ length: 10 }, (_, index) => uuid(index + 1)),
        p_failed: Array.from({ length: 15 }, (_, index) => uuid(index + 11)),
      },
    ]);
    expect(reported()).toEqual(["Expo's push service answered 503 to send"]);
  });

  it('counts them as sent when only keeping the tickets failed', async () => {
    due = [[reminder(1)]];
    other.record_push_tickets = () => new Response(null, { status: 500 });
    expect(await run()).toBe('done');
    expect(bodiesOf('finish_reward_reminders')).toEqual([{ p_sent: [uuid(1)], p_failed: [] }]);
    expect(reported()).toEqual(['record_push_tickets answered 500']);
  });

  it('reports what Expo refused, without saying whose phone', async () => {
    due = [[reminder(1), reminder(2)]];
    expo = () => ({ status: 'error', details: { error: 'MessageRateExceeded' } });
    expect(await run()).toBe('done');
    expect(reported()).toEqual(['2 of 2 notifications were refused by Expo: MessageRateExceeded']);
  });

  it('waits quietly for a migration that is not approved yet', async () => {
    other.begin_reward_reminders = () => new Response(null, { status: 404 });
    expect(await run()).toBe('not_ready');
    expect(reportServerError).not.toHaveBeenCalled();
  });

  it('stops and reports it when the database cannot say what was sent', async () => {
    due = [[reminder(1)], [reminder(2)]];
    other.finish_reward_reminders = () => new Response(null, { status: 500 });
    expect(await run()).toBe('failed');
    expect(bodiesOf('send')).toHaveLength(1);
    expect(reported()).toEqual(['finish_reward_reminders answered 500']);
  });

  it('leaves the rest for tomorrow before the function runs out of time', async () => {
    other.begin_reward_reminders = () => {
      vi.setSystemTime(Date.now() + 90_000);
      return Response.json([reminder(1)]);
    };
    expect(await run()).toBe('failed');
    expect(bodiesOf('send')).toHaveLength(3);
    expect(reported()).toEqual([
      'Not every reminder was sent in time; the rest wait until tomorrow',
    ]);
  });
});
