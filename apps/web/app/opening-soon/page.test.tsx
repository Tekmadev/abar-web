import { t } from '@tekmadev/abar-shared/copy';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { brandOgImage } from '@/lib/brand/metadata';

import OpeningSoonPage, { metadata } from './page';

describe('opening-soon page', () => {
  it('says the site is opening soon in a main landmark', () => {
    render(<OpeningSoonPage />);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('launch.title'));
    expect(screen.getByText(t('launch.badge'))).toBeInTheDocument();
    expect(screen.getByText(t('launch.body'))).toBeInTheDocument();
  });

  it('signs off, and shows no Bengali text for now', () => {
    const { container } = render(<OpeningSoonPage />);
    expect(screen.getByText(t('launch.signoff'))).toBeInTheDocument();
    expect(container.querySelector('[lang="bn"]')).toBeNull();
    // Bengali script is U+0980 to U+09FF.
    expect(container.textContent).not.toMatch(/[\u0980-\u09FF]/);
    expect(container.textContent).not.toContain(t('brand.meaning'));
  });

  it('shows the Abar logo, and the Table sun as decoration', () => {
    const { container } = render(<OpeningSoonPage />);
    expect(screen.getByRole('img', { name: t('brand.name') })).toHaveAttribute(
      'src',
      '/brand/abar-logo-horizontal-color.svg',
    );
    const loader = container.querySelector('img[src="/brand/abar-loader-on-cream.svg"]');
    expect(loader).toHaveAttribute('alt', '');
    expect(loader?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('has its own title and description, and the brand social image', () => {
    expect(metadata.title).toBe(t('launch.metaTitle'));
    expect(metadata.description).toBe(t('brand.tagline'));
    expect(metadata.openGraph?.images).toEqual([brandOgImage]);
  });
});
