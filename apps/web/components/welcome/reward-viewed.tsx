'use client';

import { useEffect, useRef } from 'react';

import { track } from '@/lib/analytics/client';

/** Sends `reward_viewed` once per page load. Draws nothing. */
export function RewardViewed(props: { restaurant: string; status: string; fresh: boolean }) {
  const sent = useRef(false);
  const { restaurant, status, fresh } = props;
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    track('reward_viewed', { restaurant, status, fresh });
  }, [restaurant, status, fresh]);
  return null;
}
