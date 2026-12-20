import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { keepFocusInView } from './keep-focus-in-view';

const scrollIntoView = vi.fn();
const scrollBefore = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');

beforeEach(() => {
  scrollIntoView.mockClear();
  Element.prototype.scrollIntoView = scrollIntoView;
});

afterEach(() => {
  vi.restoreAllMocks();
  if (scrollBefore === undefined) Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  else Object.defineProperty(Element.prototype, 'scrollIntoView', scrollBefore);
});

function showField(focusVisible: boolean) {
  render(
    <div ref={keepFocusInView}>
      <input aria-label="Name" />
    </div>,
  );
  const field = screen.getByRole('textbox', { name: 'Name' });
  vi.spyOn(field, 'matches').mockImplementation((selector) =>
    selector === ':focus-visible' ? focusVisible : false,
  );
  fireEvent.focusIn(field);
}

describe('keepFocusInView', () => {
  it('brings what the keyboard reached into view, and no further than needed', () => {
    showField(true);
    expect(scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
  });

  it('leaves the page still when a click gave the focus', () => {
    showField(false);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
