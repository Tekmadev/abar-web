import '@testing-library/jest-dom/vitest';

import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// The error view and the toast viewport load lazily. On a busy machine the first import can
// take longer than Testing Library's default one second, so findBy and waitFor wait up to five.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
});
