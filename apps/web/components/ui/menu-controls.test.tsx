import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ChoiceRow } from './choice-row';
import { QuantityStepper } from './quantity-stepper';

function Stepper({ min, start = 0 }: { min?: 0 | 1; start?: number }) {
  const [quantity, setQuantity] = useState(start);
  return (
    <QuantityStepper
      itemName="Tiramisu"
      quantity={quantity}
      onChange={setQuantity}
      min={min}
      max={3}
    />
  );
}

describe('QuantityStepper', () => {
  it('is one "+" at 0, then a pill that counts, and its minus removes the dish at 1', async () => {
    const user = userEvent.setup();
    render(<Stepper />);
    await user.click(screen.getByRole('button', { name: 'Add Tiramisu' }));
    expect(screen.getByRole('group', { name: 'Tiramisu' })).toBeInTheDocument();
    expect(screen.getByText('1 in your order')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Add one' }));
    await user.click(screen.getByRole('button', { name: 'Add one' }));
    expect(screen.getByText('3 in your order')).toBeInTheDocument();
    // At the most of one dish, "+" stops.
    expect(screen.getByRole('button', { name: 'Add one' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Remove one' }));
    await user.click(screen.getByRole('button', { name: 'Remove one' }));
    await user.click(screen.getByRole('button', { name: 'Remove Tiramisu' }));
    expect(screen.getByRole('button', { name: 'Add Tiramisu' })).toBeInTheDocument();
  });

  it('never goes under 1 in the dish sheet, and says the count its own way', () => {
    render(
      <QuantityStepper
        itemName="Tiramisu"
        quantity={1}
        onChange={vi.fn()}
        min={1}
        max={3}
        countLabel={(count) => `${String(count)} item`}
      />,
    );
    expect(screen.getByRole('button', { name: 'Remove one' })).toBeDisabled();
    expect(screen.getByText('1 item')).toBeInTheDocument();
  });

  it('can be switched off', () => {
    const { rerender } = render(
      <QuantityStepper itemName="Tiramisu" quantity={0} onChange={vi.fn()} max={3} disabled />,
    );
    expect(screen.getByRole('button', { name: 'Add Tiramisu' })).toBeDisabled();
    rerender(
      <QuantityStepper itemName="Tiramisu" quantity={2} onChange={vi.fn()} max={3} disabled />,
    );
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
  });
});

describe('ChoiceRow', () => {
  it('is a native radio with its price and description, and the row is its label', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(
      <ChoiceRow
        type="radio"
        name="crust"
        label="Gluten-free crust"
        detail="+$4.00"
        description="Not available today"
        checked={false}
        onCheckedChange={onCheckedChange}
        divider
      />,
    );
    const radio = screen.getByRole('radio', { name: 'Gluten-free crust +$4.00' });
    expect(radio).toHaveAccessibleDescription('Not available today');
    expect(screen.getByText('+$4.00')).toBeInTheDocument();
    await user.click(screen.getByText('+$4.00'));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it('is a checkbox that can be unticked, or switched off', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    const { rerender } = render(
      <ChoiceRow
        type="checkbox"
        name="toppings"
        label="Mushrooms"
        checked
        onCheckedChange={onCheckedChange}
      />,
    );
    const box = screen.getByRole('checkbox', { name: 'Mushrooms' });
    expect(box).not.toHaveAttribute('aria-describedby');
    await user.click(box);
    expect(onCheckedChange).toHaveBeenCalledWith(false);
    rerender(
      <ChoiceRow
        type="checkbox"
        name="toppings"
        label="Mushrooms"
        checked={false}
        disabled
        onCheckedChange={onCheckedChange}
      />,
    );
    expect(screen.getByRole('checkbox', { name: 'Mushrooms' })).toBeDisabled();
    expect(box.closest('label')).toHaveClass('opacity-40');

    // Only for a moment: it holds still, and does not look unavailable.
    rerender(
      <ChoiceRow
        type="checkbox"
        name="toppings"
        label="Mushrooms"
        checked={false}
        waiting
        onCheckedChange={onCheckedChange}
      />,
    );
    expect(screen.getByRole('checkbox', { name: 'Mushrooms' })).toBeDisabled();
    expect(box.closest('label')).not.toHaveClass('opacity-40');
  });
});
