/**
 * Takes the code out of the address of a group order (`/g/<code>`) before PostHog or Sentry gets
 * it. The code is a way into someone's group while the group is open, and both send the page's
 * address along with everything they report.
 */

const GROUP_PATH = /\/g\/[^/?#\s"']+/g;

function hideIn(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === 'string') return value.replace(GROUP_PATH, '/g/-');
  if (typeof value !== 'object' || value === null || seen.has(value)) return value;
  seen.add(value);
  for (const [key, inner] of Object.entries(value)) {
    const hidden = hideIn(inner, seen);
    if (hidden !== inner) Reflect.set(value, key, hidden);
  }
  return value;
}

/** The same report, with every group's code hidden in it, however deep. Changes it in place. */
export function hideGroupCodes<T extends object>(report: T): T {
  hideIn(report, new WeakSet());
  return report;
}
