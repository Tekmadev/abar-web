import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Checkbox } from './checkbox';
import { Chip } from './chip';
import { Tag } from './tag';
import { Toggle } from './toggle';

describe('Checkbox', () => {
  it('toggles when its label is clicked', async () => {
    const onCheckedChange = vi.fn();
    render(
      <Checkbox
        label="Send me offers"
        description="About 4 a month."
        onCheckedChange={onCheckedChange}
      />,
    );
    const box = screen.getByRole('checkbox', { name: 'Send me offers' });
    expect(box).toHaveAccessibleDescription('About 4 a month.');
    expect(box).not.toBeChecked();
    await userEvent.click(screen.getByText('Send me offers'));
    expect(box).toBeChecked();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it('shows the indeterminate state', () => {
    render(<Checkbox label="All items" checked="indeterminate" />);
    expect(screen.getByRole('checkbox', { name: 'All items' })).toHaveAttribute(
      'aria-checked',
      'mixed',
    );
  });

  it('cannot change when disabled', async () => {
    render(<Checkbox label="Locked" disabled />);
    const box = screen.getByRole('checkbox', { name: 'Locked' });
    await userEvent.click(box);
    expect(box).not.toBeChecked();
  });
});

describe('Toggle', () => {
  it('switches on and shows the state as text', async () => {
    const onCheckedChange = vi.fn();
    render(<Toggle label="Birthday offer" onCheckedChange={onCheckedChange} />);
    const control = screen.getByRole('switch', { name: 'Birthday offer' });
    expect(control).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Off')).toBeInTheDocument();
    await userEvent.click(control);
    expect(control).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('On')).toBeInTheDocument();
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it('follows a controlled value', () => {
    render(
      <Toggle
        label="Review request"
        checked
        showState={false}
        description="Sent after the visit."
      />,
    );
    const control = screen.getByRole('switch', { name: 'Review request' });
    expect(control).toHaveAttribute('aria-checked', 'true');
    expect(control).toHaveAccessibleDescription('Sent after the visit.');
    expect(screen.queryByText('On')).not.toBeInTheDocument();
  });
});

describe('Chip', () => {
  it('reports its pressed state', () => {
    render(
      <>
        <Chip selected>Vegan</Chip>
        <Chip selected={false}>Spicy</Chip>
        <Chip>Plain</Chip>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Vegan' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Spicy' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Plain' })).not.toHaveAttribute('aria-pressed');
  });
});

describe('Tag', () => {
  it('hides its icon from screen readers and keeps the label', () => {
    render(
      <Tag variant="diet" icon={<svg data-testid="icon" />}>
        Vegan
      </Tag>,
    );
    expect(screen.getByText('Vegan')).toBeInTheDocument();
    expect(screen.getByTestId('icon').parentElement).toHaveAttribute('aria-hidden', 'true');
  });
});
