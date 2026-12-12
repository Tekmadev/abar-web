import { t } from '@tekmadev/abar-shared/copy';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LOADER, LOADER_STILL, LOGO } from '@/lib/brand/assets';

import { AbarLogo } from './abar-logo';
import { BrandLoader } from './brand-loader';
import { TableSunArt } from './table-sun-art';

describe('AbarLogo', () => {
  it('shows the colour logo, named for screen readers', () => {
    render(<AbarLogo />);
    const logo = screen.getByRole('img', { name: t('brand.name') });
    expect(logo).toHaveAttribute('src', LOGO.light.src);
    expect(logo).toHaveAttribute('width', String(LOGO.light.width));
    expect(logo).toHaveAttribute('height', String(LOGO.light.height));
    expect(logo).toHaveClass('h-10', 'w-fit');
  });

  it('uses the reversed logo on dark backgrounds, at any size', () => {
    render(<AbarLogo tone="dark" size="lg" className="mx-auto" />);
    const logo = screen.getByRole('img', { name: t('brand.name') });
    expect(logo).toHaveAttribute('src', LOGO.dark.src);
    expect(logo).toHaveClass('h-12', 'mx-auto');
  });

  it('is fetched first when asked', () => {
    render(<AbarLogo size="sm" priority />);
    const logo = screen.getByRole('img', { name: t('brand.name') });
    expect(logo).toHaveClass('h-8');
    expect(logo).toHaveAttribute('fetchpriority', 'high');
  });

  it('is fetched normally by default', () => {
    render(<AbarLogo />);
    expect(screen.getByRole('img', { name: t('brand.name') })).not.toHaveAttribute('fetchpriority');
  });
});

describe('BrandLoader', () => {
  it('is a status that says it is loading, with the picture hidden', () => {
    const { container } = render(<BrandLoader />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(t('a11y.loading'));
    const picture = container.querySelector('img');
    expect(picture).toHaveAttribute('alt', '');
    expect(picture).toHaveAttribute('src', LOADER.light.src);
    expect(picture).toHaveClass('size-16');
  });

  it('shows the still symbol when Reduce Motion is on', () => {
    const { container } = render(<BrandLoader />);
    const still = container.querySelector('picture > source');
    expect(still).toHaveAttribute('media', '(prefers-reduced-motion: reduce)');
    expect(still).toHaveAttribute('srcset', LOADER_STILL.light.src);
  });

  it('takes its own label, tone and size', () => {
    const { container } = render(
      <BrandLoader tone="dark" size="lg" label="Finding your table" className="mx-auto" />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Finding your table');
    expect(screen.getByRole('status')).toHaveClass('mx-auto');
    expect(container.querySelector('img')).toHaveAttribute('src', LOADER.dark.src);
    expect(container.querySelector('img')).toHaveClass('size-24');
    expect(container.querySelector('source')).toHaveAttribute('srcset', LOADER_STILL.dark.src);
  });

  it('has a small size', () => {
    const { container } = render(<BrandLoader size="sm" />);
    expect(container.querySelector('img')).toHaveClass('size-12');
  });
});

describe('TableSunArt', () => {
  it('is decoration only', () => {
    const { container } = render(<TableSunArt className="w-40" />);
    const art = container.firstElementChild;
    expect(art).toHaveAttribute('aria-hidden', 'true');
    expect(art).toHaveClass('w-40', 'aspect-square');
    for (const image of container.querySelectorAll('img')) expect(image).toHaveAttribute('alt', '');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('plays the loader, then settles on the still symbol; Reduce Motion shows only the still', () => {
    const { container } = render(<TableSunArt />);
    const [still, loader] = container.querySelectorAll('img');
    expect(still).toHaveAttribute('src', LOADER_STILL.light.src);
    expect(still).toHaveClass('motion-safe:animate-settle-in');
    expect(loader).toHaveAttribute('src', LOADER.light.src);
    expect(loader).toHaveClass('motion-safe:animate-settle-out', 'motion-reduce:hidden');
  });
});
