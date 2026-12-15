'use client';

import { createContext, type ReactNode, useContext, useState } from 'react';

const PortalContainer = createContext<HTMLElement | null>(null);

/**
 * Where sheets and modals open. Inside a `ThemeScope` it is an element at the end of the
 * scope, so a restaurant's dish sheet takes the restaurant's colors (and its dark page) like
 * the rest of the page; elsewhere it is null, which Radix reads as the document body.
 */
export function usePortalContainer(): HTMLElement | null {
  return useContext(PortalContainer);
}

/** Gives the layers opened inside `children` a place to open that keeps this scope's colors. */
export function PortalHost({ children }: { children: ReactNode }) {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  return (
    <PortalContainer.Provider value={container}>
      {children}
      <div ref={setContainer} />
    </PortalContainer.Provider>
  );
}
