import type { ReactNode } from 'react';

import { AbarLogo } from '@/components/brand/abar-logo';

/**
 * A page that only says one thing: nothing here, or it did not load. Abar's logo on top, so
 * whoever scanned a code knows where they are, then the message (`EmptyState` with `h1`).
 */
export function MessagePage({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-phone flex-col bg-bg px-screen pt-8 pb-16">
      <AbarLogo size="sm" priority className="self-center" />
      <main id="main" className="flex flex-1 flex-col justify-center">
        {children}
      </main>
    </div>
  );
}
