'use client';

import { useCallback, useEffect, useRef } from 'react';

/**
 * Runs `run` one at a time, such as reading the board again: however many calls come in while one
 * runs, one more run follows it, so the last one always starts after the last call. A run that
 * throws (the network is down) ends quietly, and the next call tries again.
 */
export function useOneAtATime(run: () => Promise<void>): () => Promise<void> {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  }, [run]);
  const running = useRef(false);
  const asked = useRef(0);
  return useCallback(async () => {
    asked.current += 1;
    if (running.current) return;
    running.current = true;
    try {
      let done = 0;
      while (done < asked.current) {
        done = asked.current;
        await latest.current();
      }
    } catch {
      // Offline: the screen says so, and the next call tries again.
    } finally {
      running.current = false;
    }
  }, []);
}
