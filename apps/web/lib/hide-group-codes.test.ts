import { describe, expect, it } from 'vitest';

import { hideGroupCodes } from './hide-group-codes';

const CODE = 'K7M3QP2AK7M3QP2A';

describe('hideGroupCodes', () => {
  it('hides the code wherever an address holds it', () => {
    const report = {
      event: '$pageview',
      properties: {
        $current_url: `https://abar.food/g/${CODE}?from=chat#top`,
        $pathname: `/g/${CODE}`,
        steps: [{ data: { from: `/g/${CODE}`, to: '/r/bella-casa' } }],
        count: 2,
        nothing: null,
      },
    };
    expect(hideGroupCodes(report)).toEqual({
      event: '$pageview',
      properties: {
        $current_url: 'https://abar.food/g/-?from=chat#top',
        $pathname: '/g/-',
        steps: [{ data: { from: '/g/-', to: '/r/bella-casa' } }],
        count: 2,
        nothing: null,
      },
    });
  });

  it('leaves every other address as it is', () => {
    const report = { url: 'https://abar.food/r/bella-casa?t=12', path: '/q/ABCD2345', g: '/g' };
    expect(hideGroupCodes({ ...report })).toEqual(report);
  });

  it('copes with a report that points back at itself', () => {
    const report: { url: string; self?: object } = { url: `/g/${CODE}` };
    report.self = report;
    expect(hideGroupCodes(report).url).toBe('/g/-');
  });
});
