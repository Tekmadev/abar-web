'use client';

import { type RefObject, useEffectEvent, useLayoutEffect, useSyncExternalStore } from 'react';

/**
 * Hands over what was typed into a server-rendered field before the page's scripts ran.
 *
 * On a slow phone a diner can type while the page is still loading. The text shows in the
 * field, but no change event reaches React, so its state stays empty: the menu search would not
 * filter, and the claim form would send no number. When React takes over a field it leaves the
 * typed text in place and sets the field's `defaultValue` to the value it rendered, so once the
 * field is live any difference between the two is text the diner typed (or the browser filled
 * in). It goes to `onTyped`, as if it had just been typed, before the page is painted and before
 * `usePageLive` turns true.
 *
 * Use it in inputs whose value lives in React state and that can be server-rendered.
 */
export function useTypedBeforeHydration(inputId: string, onTyped: (value: string) => void): void {
  const handOver = useEffectEvent(onTyped);
  useLayoutEffect(() => {
    const input = document.getElementById(inputId);
    if (!(input instanceof HTMLInputElement) || input.value === input.defaultValue) return;
    handOver(input.value);
  }, [inputId]);
}

/**
 * The same for a list to pick from, inside `box`. React would put the option it rendered back, and
 * the pick would be lost: the change is said again instead, now that React hears it.
 */
export function usePickedBeforeHydration(box: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const select = box.current?.querySelector('select');
    if (!select) return;
    const rendered = Array.from(select.options).find((option) => option.defaultSelected);
    if (rendered === undefined || rendered.value === select.value) return;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, [box]);
}

const noSubscription = () => () => undefined;

/**
 * False while the page is rendered on the server and while React takes it over, true once its
 * scripts run (and at once for anything shown later). For controls that only work with them.
 */
export function usePageLive(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}
