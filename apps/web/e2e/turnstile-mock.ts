import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Plays Cloudflare Turnstile, the check against robots before a code is texted: the script a page
 * loads (e2e/test.ts puts it in the place of Cloudflare's) and the server's question about a
 * token (`ABAR_TURNSTILE_VERIFY_URL`). Like Cloudflare's, a token counts once.
 *
 * By default everybody is a person and sees nothing. The cookie `TURNSTILE_MOCK.cookie` changes
 * that for one test: `robot` gives a token that is refused, `press` shows a box to press first.
 */
export const TURNSTILE_MOCK = {
  siteKey: 'e2e-site-key',
  secretKey: 'e2e-turnstile-secret',
  scriptUrl: 'https://challenges.cloudflare.com/turnstile/v0/api.js*',
  verifyPath: '/turnstile/v0/siteverify',
  cookie: 'e2e-turnstile',
  /** What the box to press says. */
  box: "I'm a person",
} as const;

/** The page's script, as text: it runs in the browser, not here. */
export const turnstileScript = `
(() => {
  const widgets = new Map();
  let count = 0;
  const mode = () => /(?:^|; )${TURNSTILE_MOCK.cookie}=([a-z]+)/.exec(document.cookie)?.[1];
  const token = (kind) => kind + '-' + crypto.randomUUID();
  window.turnstile = {
    render(container, options) {
      if (options.sitekey !== '${TURNSTILE_MOCK.siteKey}') return undefined;
      const id = 'widget-' + ++count;
      const box = document.createElement('div');
      widgets.set(id, box);
      container.append(box);
      setTimeout(() => {
        if (!widgets.has(id)) return;
        if (mode() === 'robot') return options.callback(token('robot'));
        if (mode() !== 'press') return options.callback(token('person'));
        const compact = options.size === 'compact';
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = ${JSON.stringify(TURNSTILE_MOCK.box)};
        button.style.cssText = compact
          ? 'width:150px;height:140px;border:1px solid #6b6b6b;color:#1a1a1a;background:#fafafa'
          : 'width:100%;min-width:300px;height:65px;border:1px solid #6b6b6b;color:#1a1a1a;background:#fafafa';
        button.addEventListener('click', () => options.callback(token('person')));
        // In a shadow root, as Cloudflare's: nothing of it is the page's own.
        box.attachShadow({ mode: 'open' }).append(button);
        options['before-interactive-callback']();
      }, 30);
      return id;
    },
    remove(id) {
      widgets.get(id)?.remove();
      widgets.delete(id);
    },
  };
})();
`;

const spent = new Set<string>();

/** Cloudflare's answer to the site's server. False when the request is about something else. */
export async function answerTurnstile(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  readJson: (request: IncomingMessage) => Promise<Record<string, unknown>>,
): Promise<boolean> {
  if (request.method !== 'POST' || url.pathname !== TURNSTILE_MOCK.verifyPath) return false;
  const { secret, response: token } = await readJson(request);
  const reason = (() => {
    if (secret !== TURNSTILE_MOCK.secretKey) return 'invalid-input-secret';
    if (typeof token !== 'string' || !token.startsWith('person-')) return 'invalid-input-response';
    return spent.has(token) ? 'timeout-or-duplicate' : null;
  })();
  if (typeof token === 'string') spent.add(token);
  response
    .writeHead(200, { 'content-type': 'application/json' })
    .end(JSON.stringify({ success: reason === null, 'error-codes': reason ? [reason] : [] }));
  return true;
}
