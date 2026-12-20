import { describe, expect, it } from 'vitest';

import { printedExtra, printedPrice } from './price';

describe('a printed price', () => {
  it.each([
    ['14', 1400],
    ['$14', 1400],
    ['14.5', 1450],
    ['14.50', 1450],
    ['14,50 $', 1450],
    ['CAD 14.00', 1400],
    ['€9,90', 990],
    ['1,250', 125_000],
    ['1 250,00 $', 125_000],
    ['1,250.00', 125_000],
    ["1'250", 125_000],
    ['.95', 95],
    ['$.95', 95],
    ['Soup ....14', 1400],
    ['0', 0],
  ])('%s is %i cents', (text, cents) => {
    expect(printedPrice(text)).toBe(cents);
  });

  it.each([
    [''],
    ['MP'],
    ['Market price'],
    ['12 / 18'],
    ['12-18'],
    ['6 for 9'],
    ['12,5000'],
    ['5145550100'],
  ])('%s is for the owner to check', (text) => {
    expect(printedPrice(text)).toBeNull();
  });
});

describe('what an option adds', () => {
  it.each([
    ['', 0],
    ['free', 0],
    ['included', 0],
    ['+2.50', 250],
    ['+ $2', 200],
    ['add 3', 300],
    ['-1', -100],
    ['\u2212 $1.50', -150],
  ])('%s is %i cents', (text, cents) => {
    expect(printedExtra(text)).toBe(cents);
  });

  it('is for the owner to check when it prints two prices', () => {
    expect(printedExtra('+2 / +4')).toBeNull();
  });
});
