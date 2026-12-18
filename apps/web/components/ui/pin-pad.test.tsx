import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { PinPad, type PinPadProps } from './pin-pad';

function Pad(props: Partial<PinPadProps>) {
  const [value, setValue] = useState('');
  return (
    <PinPad
      value={value}
      onValueChange={setValue}
      onSubmit={() => undefined}
      minLength={4}
      maxLength={6}
      submitLabel="Unlock"
      {...props}
    />
  );
}

const field = () => screen.getByLabelText(tStaff('redeem.pin.label'));
const key = (name: string) => screen.getByRole('button', { name });

describe('PinPad', () => {
  it('types with the keys, deletes the last digit and submits from 4 digits', async () => {
    const onSubmit = vi.fn();
    render(<Pad onSubmit={onSubmit} />);
    expect(key(tStaff('redeem.pin.delete'))).toBeDisabled();
    for (const digit of ['4', '8', '2']) await userEvent.click(key(digit));
    expect(key('Unlock')).toBeDisabled();
    await userEvent.click(key('0'));
    expect(field()).toHaveValue('4820');
    await userEvent.click(key(tStaff('redeem.pin.delete')));
    await userEvent.click(key('7'));
    await userEvent.click(key('Unlock'));
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith('4827');
  });

  it('stops at 6 digits', async () => {
    render(<Pad />);
    for (const digit of '48271935') await userEvent.click(key(digit));
    expect(field()).toHaveValue('482719');
  });

  it('hides the PIN, keeps the system keyboard away and is not remembered', () => {
    render(<Pad />);
    expect(field()).toHaveAttribute('type', 'password');
    expect(field()).toHaveAttribute('inputmode', 'none');
    expect(field()).toHaveAttribute('autocomplete', 'off');
    expect(field()).toHaveAccessibleDescription(tStaff('redeem.pin.hint'));
  });

  it('works from a keyboard, in the field and outside it', async () => {
    const onSubmit = vi.fn();
    render(<Pad onSubmit={onSubmit} />);
    await userEvent.type(field(), '48a2');
    expect(field()).toHaveValue('482');
    (document.activeElement as HTMLElement).blur();
    await userEvent.keyboard('99{Backspace}');
    expect(field()).toHaveValue('4829');
    await userEvent.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith('4829');
  });

  it('unlocks with Enter from the heading the page starts on, but not from a button', async () => {
    const onSubmit = vi.fn();
    render(
      <>
        <h1 tabIndex={-1}>Enter your PIN</h1>
        <button type="button">Orders</button>
        <Pad onSubmit={onSubmit} />
      </>,
    );
    screen.getByRole('heading').focus();
    await userEvent.keyboard('4829');
    screen.getByRole('button', { name: 'Orders' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
    screen.getByRole('heading').focus();
    await userEvent.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith('4829');
  });

  it('leaves shortcuts alone', async () => {
    render(<Pad />);
    await userEvent.keyboard('{Meta>}1{/Meta}');
    expect(field()).toHaveValue('');
  });

  it('says what went wrong, and how much is typed, to screen readers', async () => {
    const { rerender } = render(<Pad />);
    await userEvent.click(key('4'));
    expect(screen.getByRole('status')).toHaveTextContent('1 digit typed');
    rerender(<Pad error="That PIN isn't right. 4 tries left." />);
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveAccessibleDescription("That PIN isn't right. 4 tries left.");
    expect(screen.getByRole('status')).toHaveTextContent("That PIN isn't right.");
  });

  it('takes nothing while the PIN is checked', async () => {
    const onSubmit = vi.fn();
    const { rerender } = render(<Pad onSubmit={onSubmit} />);
    for (const digit of '4827') await userEvent.click(key(digit));
    rerender(<Pad onSubmit={onSubmit} busy />);
    await userEvent.click(key('1'));
    await userEvent.keyboard('1');
    expect(field()).toHaveValue('4827');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
