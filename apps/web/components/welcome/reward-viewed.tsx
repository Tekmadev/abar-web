'use client';

import { useEffect, useRef } from 'react';

import { track } from '@/lib/analytics/client';

/** Sends `reward_viewed` once per page load. Draws nothing. */
export function RewardViewed({ restaurant, status }: { restaurant: string; status: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    track('reward_viewed', { restaurant, status });
  }, [restaurant, status]);
  return null;
}
