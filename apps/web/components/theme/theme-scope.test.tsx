import { demoThemes, pageStatusColors } from '@tekmadev/abar-shared/theme';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Modal } from '@/components/ui/modal';
import { Sheet } from '@/components/ui/sheet';

import { ThemeScope } from './theme-scope';

describe('ThemeScope', () => {
  it("opens sheets and modals inside the scope, so they take the restaurant's colors", () => {
    const { unmount } = render(
      <ThemeScope theme={demoThemes.noir.colors} page={demoThemes.noir.page}>
        <p>menu</p>
        <Sheet open title="Margherita">
          <p>Tomato and basil.</p>
        </Sheet>
      </ThemeScope>,
    );
    const scope = screen.getByText('menu').parentElement;
    expect(scope?.style.getPropertyValue('--abar-bg')).toBe('#141210');
    expect(scope).toContainElement(screen.getByRole('dialog', { name: 'Margherita' }));
    unmount();

    render(
      <ThemeScope themeId="noir">
        <p>menu</p>
        <Modal open title="Start a new order?" />
      </ThemeScope>,
    );
    expect(screen.getByText('menu').parentElement).toContainElement(
      screen.getByRole('dialog', { name: 'Start a new order?' }),
    );
  });

  it('opens sheets on the document body outside a scope', () => {
    render(
      <div data-testid="page">
        <Sheet open title="Margherita">
          <p>Tomato and basil.</p>
        </Sheet>
      </div>,
    );
    expect(screen.getByTestId('page')).not.toContainElement(
      screen.getByRole('dialog', { name: 'Margherita' }),
    );
  });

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

  it("applies a restaurant's page colors and the status colors for its scheme", () => {
    render(
      <ThemeScope theme={demoThemes.noir.colors} page={demoThemes.noir.page}>
        dark page
      </ThemeScope>,
    );
    const scope = screen.getByText('dark page');
    expect(scope.style.getPropertyValue('--abar-bg')).toBe('#141210');
    expect(scope.style.getPropertyValue('--abar-primary-soft')).toBe('#3A3020');
    expect(scope.style.getPropertyValue('--abar-success')).toBe(pageStatusColors.dark.success);
    expect(scope.style.colorScheme).toBe('dark');
  });

  it("leaves out a page the theme's primary would disappear into", () => {
    render(
      <ThemeScope
        theme={{ ...demoThemes.noir.colors, primary: '#2A2622' }}
        page={demoThemes.noir.page}
      >
        fallback
      </ThemeScope>,
    );
    const scope = screen.getByText('fallback');
    expect(scope.style.getPropertyValue('--abar-primary')).toBe('#2A2622');
    expect(scope.style.getPropertyValue('--abar-bg')).toBe('#FAF6F0');
    expect(scope.style.getPropertyValue('--abar-success')).toBe(pageStatusColors.light.success);
    expect(scope.style.colorScheme).toBe('light');
  });

  it("keeps Abar's page without page colors", () => {
    render(
      <ThemeScope theme={demoThemes.verde.colors} page={null}>
        light page
      </ThemeScope>,
    );
    // Set, not inherited: inside a dark page this scope still shows Abar's light page.
    const scope = screen.getByText('light page');
    expect(scope.style.getPropertyValue('--abar-bg')).toBe('#FAF6F0');
    expect(scope.style.getPropertyValue('--abar-ink')).toBe('#1F1B16');
    expect(scope.style.getPropertyValue('--abar-primary-soft')).toBe(
      demoThemes.verde.colors.primarySoft,
    );
  });
});
