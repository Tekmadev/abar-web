import { t } from '@tekmadev/abar-shared/copy';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import OpeningSoonPage, { metadata } from './page';

describe('opening-soon page', () => {
  it('says the site is opening soon in a main landmark', () => {
    render(<OpeningSoonPage />);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('launch.title'));
    expect(screen.getByText(t('launch.badge'))).toBeInTheDocument();
    expect(screen.getByText(t('launch.body'))).toBeInTheDocument();
  });

  it('marks the Bengali name so screen readers pronounce it in Bengali', () => {
    render(<OpeningSoonPage />);
    expect(screen.getByText(t('brand.nativeName'))).toHaveAttribute('lang', 'bn');
  });

  it('has its own title and description', () => {
    expect(metadata.title).toBe(t('launch.metaTitle'));
    expect(metadata.description).toBe(t('brand.tagline'));
  });
});
