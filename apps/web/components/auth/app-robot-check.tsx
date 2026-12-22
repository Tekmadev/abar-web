'use client';

import type { RobotCheckMessage } from '@tekmadev/abar-shared/schemas';
import { useEffect, useRef } from 'react';

import { askTurnstile } from './turnstile';

declare global {
  interface Window {
    /** What react-native-webview gives a page to talk to the app with. */
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

/**
 * Runs the check once and tells the app how it went (`RobotCheckMessage`). The app loads the page
 * again for another token. In an ordinary browser nobody is listening, and nothing runs.
 */
export function AppRobotCheck({ siteKey }: { siteKey: string }) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const app = window.ReactNativeWebView;
    const container = boxRef.current;
    if (app === undefined || container === null) return;
    let left = false;
    const tell = (message: RobotCheckMessage) => {
      if (!left) app.postMessage(JSON.stringify(message));
    };
    const { token, stop } = askTurnstile({
      siteKey,
      container,
      room: container.clientWidth,
      onInteractive: () => {
        tell({ robotCheck: 'press' });
      },
    });
    void token.then((value) => {
      tell(value === undefined ? { robotCheck: 'failed' } : { robotCheck: 'token', token: value });
    });
    return () => {
      left = true;
      stop();
    };
  }, [siteKey]);

  return <div ref={boxRef} className="flex justify-center" />;
}
