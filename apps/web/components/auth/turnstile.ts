/**
 * Cloudflare Turnstile in the browser: loads its script when it is first needed and asks for one
 * token. Most people never see it; Cloudflare shows a box to press only when it is not sure.
 * The script must come from this address and may not be kept by us (Cloudflare's rule).
 */
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** How long to wait for an answer while there is nothing on the page to press. */
const SILENT_WAIT_MS = 15_000;

/** The narrowest place the wide box fits in; a narrower one gets the compact box. */
const WIDE_BOX_PX = 300;

interface TurnstileOptions {
  sitekey: string;
  size: 'flexible' | 'compact';
  theme: 'light';
  language: 'en';
  appearance: 'interaction-only';
  retry: 'never';
  'refresh-expired': 'never';
  'response-field': boolean;
  callback: (token: string) => void;
  'error-callback': () => boolean;
  'timeout-callback': () => void;
  'unsupported-callback': () => void;
  'before-interactive-callback': () => void;
}

interface Turnstile {
  render: (container: HTMLElement, options: TurnstileOptions) => string | null | undefined;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let script: Promise<Turnstile | null> | undefined;

/** The script, loaded once. Null when it did not come; the next call tries again. */
export function loadTurnstile(): Promise<Turnstile | null> {
  script ??= new Promise((resolve) => {
    const tag = document.createElement('script');
    const done = () => {
      const turnstile = window.turnstile ?? null;
      if (turnstile === null) {
        script = undefined;
        tag.remove();
      }
      resolve(turnstile);
    };
    tag.src = SCRIPT_URL;
    tag.async = true;
    tag.addEventListener('load', done);
    tag.addEventListener('error', done);
    document.head.append(tag);
  });
  return script;
}

export interface TurnstileRequest {
  siteKey: string;
  /** Where the box goes, if it has to show. */
  container: HTMLElement;
  /** The room there is for the box, in pixels. */
  room: number;
  /** Cloudflare is not sure: the box shows, and the person has to press it. */
  onInteractive: () => void;
}

/**
 * Asks for one token: undefined when there is none, for whatever reason, which the server then
 * refuses. `stop` gives up and clears the box.
 */
export function askTurnstile(request: TurnstileRequest): {
  token: Promise<string | undefined>;
  stop: () => void;
} {
  let settle: (token: string | undefined) => void = () => undefined;
  let widget: string | null | undefined;
  let settled = false;
  const token = new Promise<string | undefined>((resolve) => {
    settle = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (typeof widget === 'string') window.turnstile?.remove(widget);
      resolve(value);
    };
  });
  const giveUp = () => {
    settle(undefined);
  };
  const timer = setTimeout(giveUp, SILENT_WAIT_MS);

  void loadTurnstile().then((turnstile) => {
    if (settled) return;
    if (turnstile === null) {
      giveUp();
      return;
    }
    widget = turnstile.render(request.container, {
      sitekey: request.siteKey,
      size: request.room < WIDE_BOX_PX ? 'compact' : 'flexible',
      theme: 'light',
      language: 'en',
      appearance: 'interaction-only',
      retry: 'never',
      'refresh-expired': 'never',
      'response-field': false,
      callback: settle,
      // True: we have dealt with it, so nothing goes to the console.
      'error-callback': () => {
        giveUp();
        return true;
      },
      'timeout-callback': giveUp,
      'unsupported-callback': giveUp,
      'before-interactive-callback': () => {
        // From here the person decides how long it takes.
        clearTimeout(timer);
        request.onInteractive();
      },
    });
    if (typeof widget !== 'string') giveUp();
  });

  return { token, stop: giveUp };
}
