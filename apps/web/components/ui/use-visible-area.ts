'use client';

import { useEffect } from 'react';

/**
 * Keeps two sizes on `<html>` while `active`, for a sheet someone types in: an on-screen keyboard
 * covers the bottom of the page without making the window smaller (iOS, and Android since
 * Chrome 108), so anything fixed to the bottom ends up behind it.
 *
 * - `--abar-keyboard`: how much of the bottom is covered.
 * - `--abar-visible-height`: the height that is left to see.
 */
export function useVisibleArea(active: boolean): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) return;
    const { style } = document.documentElement;
    const update = () => {
      // Zooming in with two fingers also makes the visible part smaller; that is not a keyboard.
      if (viewport.scale > 1.01) return;
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      style.setProperty('--abar-keyboard', `${String(Math.max(0, Math.round(covered)))}px`);
      style.setProperty('--abar-visible-height', `${String(Math.round(viewport.height))}px`);
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      style.removeProperty('--abar-keyboard');
      style.removeProperty('--abar-visible-height');
    };
  }, [active]);
}
