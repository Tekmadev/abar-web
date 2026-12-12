import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findHardcodedStyles, stripComments } from './check-hardcoded-styles.mjs';

const rules = (source) =>
  findHardcodedStyles(source).map((finding) => `${finding.rule}:${finding.value}`);

describe('findHardcodedStyles', () => {
  it('flags raw colors', () => {
    assert.deepEqual(rules(`const a = '#FFF'; const b = "#1f1b16"; const c = 'rgb(0 0 0)';`), [
      'hex color:#FFF',
      'hex color:#1f1b16',
      'color function:rgb(',
    ]);
    assert.deepEqual(rules(`<div className="bg-[#ff0000] text-[oklch(0.5_0.1_20)]" />`), [
      'hex color:#ff0000',
      'color function:oklch(',
    ]);
  });

  it('flags raw sizes', () => {
    assert.deepEqual(rules(`<div className="w-[13px] mt-[1.5rem]" style={{ top: '4px' }} />`), [
      'pixel value:13px',
      'pixel value:4px',
      'arbitrary rem or em value:[1.5rem]',
    ]);
  });

  it('flags radius classes that are not tokens, which make no CSS here', () => {
    assert.deepEqual(
      rules(`<a className="rounded-sm md:rounded-t-lg rounded-tl-2xl focus-visible:rounded-xl" />`),
      [
        'radius that is not a token:rounded-sm',
        'radius that is not a token:rounded-t-lg',
        'radius that is not a token:rounded-tl-2xl',
        'radius that is not a token:rounded-xl',
      ],
    );
    assert.deepEqual(
      rules(
        `<a className="rounded-checkbox rounded-card rounded-pill rounded-full rounded-none" />`,
      ),
      [],
    );
  });

  it('allows tokens, Tailwind scale classes, anchors and URLs', () => {
    assert.deepEqual(
      rules(
        `<a href="#main" className="px-4 py-2 size-touch h-(--abar-button-height) bg-primary">x</a>; fetch('https://a.b/#cafe');`,
      ),
      [],
    );
  });

  it('ignores comments but not strings', () => {
    assert.deepEqual(rules(`// 24px box\n/* #fff */\nconst s = '// 2px';`), ['pixel value:2px']);
  });

  it('honours the allow marker on the same or next line', () => {
    assert.deepEqual(
      rules(
        `const a = '3px'; // allow-hardcoded-style: hairline\n// allow-hardcoded-style: brand\nconst b = '#000';\nconst c = '#111';`,
      ),
      ['hex color:#111'],
    );
  });

  it('keeps line numbers when stripping block comments', () => {
    const { code } = stripComments('/*\n\n*/\nx');
    assert.equal(code.split('\n').length, 4);
    assert.equal(findHardcodedStyles('/*\n*/\nconst a = "#abc";')[0]?.line, 3);
  });
});
