'use client';

import { useEffect } from 'react';

import { analytics } from '@/lib/analytics/client';
import { publicEnv } from '@/lib/env/public';
import { hideGroupCodes } from '@/lib/hide-group-codes';
import { areaForHost, areaForPath } from '@/lib/routing/areas';

/**
 * Loads PostHog after the page is idle, so it never delays the first screen.
 * Privacy (build plan section 4): no session replay, no autocapture of page content,
 * Do Not Track respected, people are only profiled after they sign in.
 * Without NEXT_PUBLIC_POSTHOG_KEY nothing loads and nothing is sent.
 */
export function AnalyticsLoader() {
  useEffect(() => {
    const key = publicEnv.NEXT_PUBLIC_POSTHOG_KEY;
    if (!key) {
      analytics.disable();
      return;
    }

    let cancelled = false;
    const load = async () => {
      const { default: posthog } = await import('posthog-js');
      if (cancelled) return;
      posthog.init(key, {
        api_host: publicEnv.NEXT_PUBLIC_POSTHOG_HOST,
        defaults: '2026-08-30',
        capture_pageview: 'history_change',
        capture_pageleave: true,
        autocapture: false,
        disable_session_recording: true,
        // Nothing but our own scripts runs on our pages (lib/security/content-security-policy.ts).
        disable_external_dependency_loading: true,
        respect_dnt: true,
        person_profiles: 'identified_only',
        persistence: 'localStorage',
        before_send: hideGroupCodes,
      });
      const area =
        areaForHost(window.location.host, publicEnv.NEXT_PUBLIC_ROOT_DOMAIN) ??
        areaForPath(window.location.pathname);
      analytics.register({ area });
      analytics.attach(posthog);
    };

    const start = () => {
      void load();
    };
    // Safari added requestIdleCallback late; fall back to a timer there.
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(start, { timeout: 4000 });
      return () => {
        cancelled = true;
        window.cancelIdleCallback(handle);
      };
    }
    const timer = window.setTimeout(start, 2000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  return null;
}
