import 'server-only';

import { createHmac } from 'node:crypto';
import { isIPv4, isIPv6 } from 'node:net';

/**
 * The part of a visitor's address the lead form's rate limit counts: an IPv4 address as it
 * is, an IPv6 address by its /64 prefix (one home or phone usually gets a whole /64), and an
 * IPv4 address written as IPv6 (`::ffff:203.0.113.7`) as IPv4. Anything else: `undefined`.
 */
export function ipRateKey(ip: string | null | undefined): string | undefined {
  const address = ip?.trim().replace(/%.*$/, '').toLowerCase();
  if (!address) return undefined;
  if (isIPv4(address)) return address;
  if (!isIPv6(address)) return undefined;

  const groups = ipv6Groups(address);
  const [, , , , , sixth, seventh = '0', eighth = '0'] = groups;
  if (groups.slice(0, 5).every((group) => group === '0') && sixth === 'ffff') {
    const high = parseInt(seventh, 16);
    const low = parseInt(eighth, 16);
    return `${String(high >> 8)}.${String(high & 0xff)}.${String(low >> 8)}.${String(low & 0xff)}`;
  }
  return `${groups.slice(0, 4).join(':')}::/64`;
}

/** The eight 16-bit groups of a valid IPv6 address, lowercase and without leading zeros. */
function ipv6Groups(address: string): string[] {
  let text = address;
  // A trailing dotted IPv4 part (`64:ff9b::192.0.2.1`) holds the last two groups.
  const dotted = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(1).map(Number) as [number, number, number, number];
    text = `${text.slice(0, dotted.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head = '', tail] = text.split('::');
  const left = head === '' ? [] : head.split(':');
  const right = tail === undefined || tail === '' ? [] : tail.split(':');
  const zeros = Array.from({ length: 8 - left.length - right.length }, () => '0');
  return [...left, ...(tail === undefined ? [] : zeros), ...right].map((group) =>
    parseInt(group, 16).toString(16),
  );
}

/** HMAC-SHA256 (hex) of a rate-limit key with the server-only secret. The address is never stored. */
export function hashIpKey(key: string, secret: string): string {
  return createHmac('sha256', secret).update(key).digest('hex');
}
