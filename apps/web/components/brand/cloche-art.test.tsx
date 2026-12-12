import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ClocheArt } from './cloche-art';

describe('ClocheArt', () => {
  it('is hidden from assistive technology', () => {
    const { container } = render(<ClocheArt className="w-40" />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg).toHaveClass('w-40');
  });

  it('animates the steam only when motion is allowed, one curl after another', () => {
    const { container } = render(<ClocheArt />);
    const steam = [...container.querySelectorAll('path.motion-safe\\:animate-steam')];
    expect(steam).toHaveLength(3);
    expect(steam.map((path) => (path as SVGPathElement).style.animationDelay)).toEqual([
      '0s',
      '1.2s',
      '2.4s',
    ]);
  });
});
