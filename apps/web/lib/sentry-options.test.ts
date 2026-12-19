import { describe, expect, it } from 'vitest';

import { sentryOptions } from './sentry-options';

describe('sentryOptions', () => {
  const options = sentryOptions('https://key@sentry.example.test/1', 'production');

  it('sends no personal data', () => {
    expect(options.sendDefaultPii).toBe(false);
  });

  it("takes the code of a group's link out of errors and traces", () => {
    const url = 'https://abar.food/g/K7M3QP2AK7M3QP2A';
    expect(options.beforeSend({ request: { url } })).toEqual({
      request: { url: 'https://abar.food/g/-' },
    });
    expect(options.beforeSendSpan({ attributes: { 'url.full': url } })).toEqual({
      attributes: { 'url.full': 'https://abar.food/g/-' },
    });
  });
});
