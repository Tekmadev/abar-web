import '@testing-library/jest-dom/vitest';

import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// The error view and the toast viewport load lazily. On a busy machine the first import can
// take longer than Testing Library's default one second, so findBy and waitFor wait up to five.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
});

// jsdom draws nothing and has no scrollIntoView. A test that cares puts its own in place.
if (typeof Element !== 'undefined' && typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => undefined;
}

// Radix measures some controls with ResizeObserver (a checkbox inside a form), which jsdom
// does not have. Nothing is drawn, so there is never a size to report.
if (typeof globalThis.ResizeObserver === 'undefined') {
  const nothingToMeasure = () => undefined;
  globalThis.ResizeObserver = class {
    observe = nothingToMeasure;
    unobserve = nothingToMeasure;
    disconnect = nothingToMeasure;
  };
}
