/**
 * Scrolls what the keyboard has just reached clear of a bar that stays in view, by the
 * `scroll-margin` it has. Chrome does this by itself; Safari counts a field behind the bar as
 * in view and leaves it there. A click never scrolls a button away from under the pointer,
 * since only focus worth showing counts. For the `ref` of the list or form beside the bar.
 */
export function keepFocusInView(area: HTMLElement | null): (() => void) | undefined {
  if (area === null) return undefined;
  const show = (event: FocusEvent) => {
    const focused = event.target;
    if (focused instanceof HTMLElement && focused.matches(':focus-visible')) {
      focused.scrollIntoView({ block: 'nearest' });
    }
  };
  area.addEventListener('focusin', show);
  return () => {
    area.removeEventListener('focusin', show);
  };
}
