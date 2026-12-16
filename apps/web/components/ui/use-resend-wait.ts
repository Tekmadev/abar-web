'use client';

import { SMS_RESEND_WAIT_SECONDS } from '@tekmadev/abar-shared/constants';
import { useEffect, useState } from 'react';

/**
 * Seconds until a new texted code may be asked for, from when the code step first shows or
 * `restart` runs. The clock is read only in the browser, never while the page is rendered on
 * the server.
 */
export function useResendWait(): { secondsLeft: number; restart: () => void } {
  const [secondsLeft, setSecondsLeft] = useState(SMS_RESEND_WAIT_SECONDS);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const until = Date.now() + SMS_RESEND_WAIT_SECONDS * 1000;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) window.clearInterval(timer);
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [round]);
  return {
    secondsLeft,
    restart: () => {
      setSecondsLeft(SMS_RESEND_WAIT_SECONDS);
      setRound((value) => value + 1);
    },
  };
}
