'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { publicEnv } from '@/lib/env/public';

import { askTurnstile, loadTurnstile } from './turnstile';

export interface RobotCheck {
  /** Loads the check ahead, when someone starts on the form, so sending does not wait for it. */
  prepare: () => void;
  /** A token for one request; undefined when the check is off or gave none. */
  ask: () => Promise<string | undefined>;
  /** Goes above the form's button: empty, unless Cloudflare wants the person to press something. */
  box: ReactNode;
}

/**
 * The check against robots in front of a texted code (lib/auth/robot-check.ts). Off, and without
 * any script, until NEXT_PUBLIC_TURNSTILE_SITE_KEY is set.
 */
export function useRobotCheck(): RobotCheck {
  const siteKey = publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const boxRef = useRef<HTMLDivElement>(null);
  const stopRef = useRef<(() => void) | undefined>(undefined);
  const [interactive, setInteractive] = useState(false);

  useEffect(
    () => () => {
      stopRef.current?.();
    },
    [],
  );
  // The button that was pressed is waiting by now. Going to the box brings it into view, says what
  // it is to a screen reader, and makes it the next stop of the keyboard.
  useEffect(() => {
    if (interactive) boxRef.current?.focus();
  }, [interactive]);

  return {
    prepare: () => {
      if (siteKey !== undefined) void loadTurnstile();
    },
    ask: async () => {
      const container = boxRef.current;
      if (siteKey === undefined || container === null) return undefined;
      stopRef.current?.();
      const { token, stop } = askTurnstile({
        siteKey,
        container,
        room: container.parentElement?.clientWidth ?? 0,
        onInteractive: () => {
          setInteractive(true);
        },
      });
      stopRef.current = stop;
      const answer = await token;
      setInteractive(false);
      return answer;
    },
    box:
      siteKey === undefined ? null : (
        <div
          ref={boxRef}
          role="group"
          aria-label={t('signIn.robotCheck')}
          tabIndex={-1}
          // Cloudflare needs the place to be on the page before it decides whether to show a box.
          className={interactive ? 'outline-none' : 'absolute size-0 overflow-hidden'}
        />
      ),
  };
}
