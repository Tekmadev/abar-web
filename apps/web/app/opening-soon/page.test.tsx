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

  it('signs off, and shows no Bengali text for now', () => {
    const { container } = render(<OpeningSoonPage />);
    expect(screen.getByText(t('launch.signoff'))).toBeInTheDocument();
    expect(container.querySelector('[lang="bn"]')).toBeNull();
    // Bengali script is U+0980 to U+09FF.
    expect(container.textContent).not.toMatch(/[\u0980-\u09FF]/);
    expect(container.textContent).not.toContain(t('brand.meaning'));
  });

  it('has its own title and description', () => {
    expect(metadata.title).toBe(t('launch.metaTitle'));
    expect(metadata.description).toBe(t('brand.tagline'));
  });
});
