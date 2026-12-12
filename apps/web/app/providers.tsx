'use client';

import type { ReactNode } from 'react';

import { AnalyticsLoader } from '@/components/analytics/analytics-loader';
import { ToastProvider } from '@/components/ui/toast';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      {children}
      <AnalyticsLoader />
    </ToastProvider>
  );
}
