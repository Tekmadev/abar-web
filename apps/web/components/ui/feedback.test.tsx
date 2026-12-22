import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Banner } from './banner';
import { Card } from './card';
import { EmptyState } from './empty-state';
import { clampProgress, Progress } from './progress';
import { Skeleton, SkeletonGroup, SkeletonText } from './skeleton';
import { Stepper, stepState } from './stepper';

describe('Banner', () => {
  it('uses an alert for danger and a polite status otherwise', () => {
    render(
      <>
        <Banner tone="danger" title="Something went wrong" />
        <Banner tone="success" title="Saved" />
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });

  it('can be dismissed', async () => {
    const onDismiss = vi.fn();
    render(
      <Banner
        title="Offline"
        onDismiss={onDismiss}
        action={<button type="button">Retry</button>}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('Skeleton', () => {
  it('announces loading once and hides the shapes', () => {
    const { container } = render(
      <SkeletonGroup>
        <Skeleton className="h-4" />
        <SkeletonText lines={2} />
      </SkeletonGroup>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(3);
  });

  it('draws one full line for a single-line text skeleton', () => {
    const { container } = render(<SkeletonText lines={1} />);
    expect(container.querySelector('.w-full')).not.toBeNull();
  });
});

describe('EmptyState', () => {
  it('shows a heading, body and action', () => {
    render(
      <EmptyState
        icon={<svg />}
        title="No rewards yet"
        body="Scan a table QR."
        action={<button type="button">Find one</button>}
      />,
    );
    expect(screen.getByRole('heading', { name: 'No rewards yet' })).toBeInTheDocument();
    expect(screen.getByText('Scan a table QR.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Find one' })).toBeInTheDocument();
  });
});

describe('Progress', () => {
  it('exposes value, range and spoken text', () => {
    render(<Progress label="Punch card" value={3} max={5} showValue />);
    const bar = screen.getByRole('progressbar', { name: 'Punch card' });
    expect(bar).toHaveAttribute('aria-valuenow', '3');
    expect(bar).toHaveAttribute('aria-valuemax', '5');
    expect(bar).toHaveAttribute('aria-valuetext', '3 of 5');
    expect(screen.getByText('3 of 5')).toBeInTheDocument();
  });

  it('clamps bad values', () => {
    expect(clampProgress(7, 5)).toBe(5);
    expect(clampProgress(-1, 5)).toBe(0);
    expect(clampProgress(Number.NaN, 5)).toBe(0);
    expect(clampProgress(1, 0)).toBe(0);
    render(<Progress label="Broken" value={2} max={0} hideLabel />);
    expect(screen.getByRole('progressbar', { name: 'Broken' })).toHaveAttribute(
      'aria-valuemax',
      '1',
    );
  });
});

describe('Stepper', () => {
  it('marks the current step and says each step state', () => {
    render(<Stepper steps={['Restaurant', 'Brand', 'Menu']} current={1} />);
    const items = screen.getAllByRole('listitem');
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(items[0]).toHaveTextContent('Restaurant, Step 1 of 3, done');
    expect(items[1]).toHaveTextContent('Brand, Step 2 of 3, current step');
    expect(items[2]).toHaveTextContent('Menu, Step 3 of 3, not started');
  });

  it('does not call a step done that was left for later', () => {
    render(<Stepper steps={['Restaurant', 'Brand', 'Menu']} current={2} later={[1]} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Restaurant, Step 1 of 3, done');
    expect(items[1]).toHaveTextContent('Brand, Step 2 of 3, not started');
    expect(items[2]).toHaveTextContent('Menu, Step 3 of 3, current step');
    // The line leads from the first step to the second, and stops there.
    const colored = items.map((item) => item.querySelectorAll('.h-0\\.5.bg-primary').length);
    expect(colored).toEqual([1, 1, 0]);
  });

  it('computes step states', () => {
    expect(stepState(0, 1)).toBe('done');
    expect(stepState(1, 1)).toBe('current');
    expect(stepState(2, 1)).toBe('upcoming');
  });
});

describe('Card', () => {
  it('renders as a div or as its child', () => {
    render(
      <>
        <Card data-testid="plain">Plain</Card>
        <Card asChild interactive>
          <a href="/reward">Reward</a>
        </Card>
      </>,
    );
    expect(screen.getByTestId('plain').tagName).toBe('DIV');
    expect(screen.getByRole('link', { name: 'Reward' }).className).toContain('rounded-card');
  });
});
