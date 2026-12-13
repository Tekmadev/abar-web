import { createHash } from 'node:crypto';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { sha256Hex, utf8Bytes } from './sha256';

const node = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

describe('sha256Hex', () => {
  it('matches the FIPS 180-4 examples', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  it('handles every padding boundary', () => {
    for (let length = 0; length <= 130; length += 1) {
      const text = 'a'.repeat(length);
      expect(sha256Hex(text), String(length)).toBe(node(text));
    }
  });

  it('agrees with Node for any text, including accents, emoji and lone surrogates', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 300 }), (text) => {
        expect(sha256Hex(text)).toBe(node(text));
      }),
      { numRuns: 300 },
    );
    expect(sha256Hex('a\uDC00b')).toBe(node('a\uDC00b'));
  });

  it('agrees with Node on a long text', () => {
    const text = 'Café Été 🍜 '.repeat(2000);
    expect(sha256Hex(text)).toBe(node(text));
  });
});

describe('utf8Bytes', () => {
  it('encodes like TextEncoder', () => {
    const encoder = new TextEncoder();
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 100 }), (text) => {
        expect(utf8Bytes(text)).toEqual([...encoder.encode(text)]);
      }),
    );
    expect(utf8Bytes('\uD800')).toEqual([0xef, 0xbf, 0xbd]);
  });
});
