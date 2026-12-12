import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ThemeScope } from './theme-scope';

describe('ThemeScope', () => {
  it('applies a demo theme by id', () => {
    render(<ThemeScope themeId="verde">content</ThemeScope>);
    expect(screen.getByText('content')).toHaveAttribute('data-abar-theme', 'verde');
  });

  it('applies a custom theme as CSS variables', () => {
    render(
      <ThemeScope
        theme={{
          primary: '#123456',
          onPrimary: '#FFFFFF',
          primarySoft: '#E8EEF4',
          headerBg: '#123456',
          onHeader: '#FFFFFF',
        }}
      >
        custom
      </ThemeScope>,
    );
    const scope = screen.getByText('custom');
    expect(scope.style.getPropertyValue('--abar-primary')).toBe('#123456');
    expect(scope.style.getPropertyValue('--abar-on-header')).toBe('#FFFFFF');
  });
});
