import { describe, expect, it } from 'vitest';

import { cn } from './cn';

describe('cn', () => {
  it('keeps a token text size and a token text color together', () => {
    expect(cn('text-h1', 'text-ink')).toBe('text-h1 text-ink');
  });

  it('lets the last size or color win', () => {
    expect(cn('text-h1 text-ink', 'text-small text-muted')).toBe('text-small text-muted');
    expect(cn('bg-primary', 'bg-surface')).toBe('bg-surface');
    expect(cn('rounded-card', 'rounded-pill')).toBe('rounded-pill');
    expect(cn('shadow-float', 'shadow-sheet')).toBe('shadow-sheet');
    expect(cn('h-button', 'h-button-lg')).toBe('h-button-lg');
  });

  it('accepts conditional inputs', () => {
    const disabled = (value: boolean) => value && 'opacity-50';
    expect(cn('px-4', disabled(false), ['py-2'])).toBe('px-4 py-2');
    expect(cn('px-4', disabled(true))).toBe('px-4 opacity-50');
  });
});
