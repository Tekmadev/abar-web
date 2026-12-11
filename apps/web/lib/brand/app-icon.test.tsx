/** @vitest-environment node */
import { describe, expect, it } from 'vitest';

import { appIcon } from './app-icon';

describe('appIcon', () => {
  it('draws a PNG of the requested size', async () => {
    const response = appIcon(64);
    expect(response.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await response.arrayBuffer());
    // PNG signature, then the IHDR width and height (64 x 64).
    expect([...bytes.slice(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(16)).toBe(64);
    expect(view.getUint32(20)).toBe(64);
  });
});
