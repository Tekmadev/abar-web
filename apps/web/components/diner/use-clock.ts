import { useEffect, useState, useSyncExternalStore } from 'react';

/** How often the menu checks the time again: section hours and sold-out times. */
export const MENU_CLOCK_MS = 60_000;

/**
 * The current time, starting from when the server drew the page (so the browser's first
 * render matches it), then updated at each new minute and when the diner comes back to the tab.
 */
export function useNow(renderedAt: string): Date {
  const [now, setNow] = useState(() => new Date(renderedAt));

  useEffect(() => {
    const tick = () => {
      setNow(new Date());
    };
    let interval: ReturnType<typeof setInterval> | undefined;
    // First tick at the next whole minute, then every minute.
    const first = setTimeout(
      () => {
        tick();
        interval = setInterval(tick, MENU_CLOCK_MS);
      },
      MENU_CLOCK_MS - (Date.now() % MENU_CLOCK_MS),
    );
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return now;
}

function subscribeOnline(listener: () => void): () => void {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}

/** Whether the browser is online. True on the server and during hydration. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}
