/** @vitest-environment node */
import { createHmac } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { hashIpKey, ipRateKey } from './ip';

describe('ipRateKey', () => {
  it('keeps an IPv4 address as it is', () => {
    expect(ipRateKey('203.0.113.7')).toBe('203.0.113.7');
    expect(ipRateKey(' 198.51.100.20 ')).toBe('198.51.100.20');
  });

  it('counts an IPv6 address by its /64 network, however it is written', () => {
    const key = '2001:db8:85a3:8d3::/64';
    expect(ipRateKey('2001:db8:85a3:8d3:1319:8a2e:370:7348')).toBe(key);
    expect(ipRateKey('2001:0DB8:85A3:08D3:0000:0000:0000:0001')).toBe(key);
    expect(ipRateKey('2001:db8:85a3:8d3::1')).toBe(key);
    expect(ipRateKey('2001:db8:85a3:8d3::1%eth0')).toBe(key);
    expect(ipRateKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(ipRateKey('::1')).toBe('0:0:0:0::/64');
    expect(ipRateKey('::')).toBe('0:0:0:0::/64');
    expect(ipRateKey('fe80::')).toBe('fe80:0:0:0::/64');
  });

  it('reads an IPv4 address written as IPv6 as IPv4', () => {
    expect(ipRateKey('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(ipRateKey('::ffff:cb00:7107')).toBe('203.0.113.7');
    // Other embedded forms stay IPv6.
    expect(ipRateKey('64:ff9b::192.0.2.1')).toBe('64:ff9b:0:0::/64');
  });

  it.each([undefined, null, '', '  ', 'unknown', '203.0.113', '203.0.113.7, 10.0.0.1', '1::2::3'])(
    'has no key for %s',
    (value) => {
      expect(ipRateKey(value)).toBeUndefined();
    },
  );
});

describe('hashIpKey', () => {
  it('is an HMAC-SHA256 with the server secret, never the address itself', () => {
    const secret = 'x'.repeat(32);
    const hash = hashIpKey('203.0.113.7', secret);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(createHmac('sha256', secret).update('203.0.113.7').digest('hex'));
    expect(hashIpKey('203.0.113.7', 'y'.repeat(32))).not.toBe(hash);
  });
});
