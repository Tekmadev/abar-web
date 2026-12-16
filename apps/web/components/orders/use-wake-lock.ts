'use client';

import { useEffect } from 'react';

/**
 * Keeps the screen on while the Orders screen shows, where the browser allows it (the Screen
 * Wake Lock API, on https). The browser lets go when the tab is hidden; it is asked again when
 * the tab shows. Nothing happens where the API is missing: the tablet's own settings decide.
 */
export function useWakeLock(): void {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const request = async () => {
      if (document.visibilityState !== 'visible' || (lock !== null && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (stopped) void next.release();
        else lock = next;
      } catch {
        // Refused (battery saver, not https): the screen follows the tablet's settings.
      }
    };
    const onVisible = () => {
      void request();
    };
    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, []);
}
