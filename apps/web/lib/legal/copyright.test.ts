import { describe, expect, it } from 'vitest';

import { siteCopyright } from './copyright';

describe('siteCopyright', () => {
  it('names the company and the year of the build', () => {
    expect(siteCopyright('2031', 'Example Company Inc.')).toEqual({
      year: '2031',
      legalName: 'Example Company Inc.',
    });
  });

  it('is left out while the year or the legal name is missing', () => {
    expect(siteCopyright(undefined, 'Example Company Inc.')).toBeUndefined();
    expect(siteCopyright('', 'Example Company Inc.')).toBeUndefined();
    expect(siteCopyright('2031', null)).toBeUndefined();
    expect(siteCopyright('2031', '')).toBeUndefined();
  });

  it('takes only a plain year', () => {
    expect(siteCopyright('31', 'Example Company Inc.')).toBeUndefined();
    expect(siteCopyright('2031-01-01', 'Example Company Inc.')).toBeUndefined();
    expect(siteCopyright('<b>2031</b>', 'Example Company Inc.')).toBeUndefined();
  });
});
