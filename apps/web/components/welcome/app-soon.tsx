'use client';

import { lazy, Suspense, useState } from 'react';

/** The words of the "coming soon" sheet, read from the catalogue on the server. */
export interface AppSoonText {
  title: string;
  body: string;
  done: string;
}

const AppSoonSheet = lazy(() => import('./app-soon-sheet'));

/**
 * The "coming soon" sheet and whether it is open. The sheet's code loads the first time it is
 * opened, so a page that never opens it does not carry it.
 */
export function useAppSoon(text: AppSoonText) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const sheet = used ? (
    <Suspense fallback={null}>
      <AppSoonSheet open={open} onOpenChange={setOpen} text={text} />
    </Suspense>
  ) : null;
  return {
    open: () => {
      setUsed(true);
      setOpen(true);
    },
    sheet,
  };
}
