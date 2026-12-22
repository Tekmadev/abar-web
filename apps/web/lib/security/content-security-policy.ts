/**
 * What a page may load and where it may send data (next.config.ts sends it with every page).
 * Pages are prerendered, so there is no nonce per visit and inline scripts stay allowed (Next's
 * own are inline). What it does stop: scripts, frames and plugins from elsewhere, data sent to an
 * address that is not ours, a form or a `<base>` that points elsewhere, and our pages in a frame.
 */

export interface PolicyOptions {
  supabaseUrl?: string | undefined;
  posthogKey?: string | undefined;
  posthogHost: string;
  sentryDsn?: string | undefined;
  /** Cloudflare's check against robots is on (components/auth/turnstile.ts): a script and a frame. */
  robotCheck?: boolean;
  /** `next dev`, whose scripts use `eval`. */
  development?: boolean;
  /** Vercel's comment toolbar, which Vercel adds to previews only. */
  preview?: boolean;
}

function origin(address: string | undefined): string[] {
  const url = address === undefined ? null : URL.parse(address);
  return url === null ? [] : [url.origin];
}

/** Realtime (the Orders screen) is a web socket at the same host. */
function socket(address: string | undefined): string[] {
  return origin(address).map((value) => value.replace(/^http/, 'ws'));
}

/** PostHog answers with its settings from a second host, as its own client works it out. */
function posthogOrigins(host: string): string[] {
  return origin(host).flatMap((value) => {
    const region = /^https:\/\/([a-z]+)\.i\.posthog\.com$/.exec(value)?.[1];
    return region === undefined ? [value] : [value, `https://${region}-assets.i.posthog.com`];
  });
}

export function contentSecurityPolicy(options: PolicyOptions): string {
  const { supabaseUrl, posthogKey, posthogHost, sentryDsn, robotCheck, development, preview } =
    options;
  const toolbar = preview === true ? ['https://vercel.live'] : [];
  const cloudflare = robotCheck === true ? ['https://challenges.cloudflare.com'] : [];
  const frames = [...cloudflare, ...toolbar];
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      "'unsafe-inline'",
      ...(development === true ? ["'unsafe-eval'"] : []),
      ...cloudflare,
      ...toolbar,
    ],
    'style-src': ["'self'", "'unsafe-inline'", ...toolbar],
    // blob: and data: are a logo or a photo its owner just chose, before it is sent.
    'img-src': [
      "'self'",
      'blob:',
      'data:',
      ...origin(supabaseUrl),
      ...toolbar,
      ...(preview === true ? ['https://vercel.com'] : []),
    ],
    'font-src': ["'self'", ...toolbar, ...(preview === true ? ['https://assets.vercel.com'] : [])],
    'connect-src': [
      "'self'",
      ...origin(supabaseUrl),
      ...socket(supabaseUrl),
      ...(posthogKey === undefined ? [] : posthogOrigins(posthogHost)),
      ...origin(sentryDsn),
      ...(development === true ? ['ws:'] : []),
      ...toolbar,
      ...(preview === true ? ['wss://ws-us3.pusher.com'] : []),
    ],
    'frame-src': frames.length > 0 ? frames : ["'none'"],
    // 'self', not 'none': Safari shows our own PDF of table cards as a plugin.
    'object-src': ["'self'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${[...new Set(sources)].join(' ')}`)
    .join('; ');
}
