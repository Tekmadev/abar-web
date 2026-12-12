import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CodeInput } from './code-input';
import { PhoneInput } from './phone-input';
import { SearchInput } from './search-input';
import { TextInput } from './text-input';

describe('TextInput', () => {
  it('links the label, hint and error to the input', () => {
    render(
      <TextInput label="First name" hint="As it should appear." error="Please fill this in." />,
    );
    const input = screen.getByLabelText('First name');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Please fill this in. As it should appear.');
  });

  it('has no description or invalid state when there is nothing to say', () => {
    render(<TextInput label="First name" />);
    const input = screen.getByLabelText('First name');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAttribute('aria-describedby');
  });

  it('marks optional fields in the label', () => {
    render(<TextInput label="Birthday" optional />);
    expect(screen.getByLabelText('Birthday (Optional)')).toBeInTheDocument();
  });
});

describe('PhoneInput', () => {
  it('formats as you type and reports digits and the E.164 number', async () => {
    const onValueChange = vi.fn();
    render(<PhoneInput onValueChange={onValueChange} />);
    const input = screen.getByLabelText('Mobile number');
    expect(input).toHaveAttribute('type', 'tel');
    expect(input).toHaveAttribute('autocomplete', 'tel-national');
    await userEvent.type(input, '4165550182');
    expect(input).toHaveValue('(416) 555-0182');
    expect(onValueChange).toHaveBeenLastCalledWith('4165550182', '+14165550182');
  });

  it('can be marked optional, with its own label', () => {
    render(<PhoneInput label="Phone" optional />);
    expect(screen.getByLabelText('Phone (Optional)')).toHaveAttribute('type', 'tel');
  });

  it('announces the +1 prefix with the field', () => {
    render(<PhoneInput hint="We'll text a code." />);
    expect(screen.getByLabelText('Mobile number')).toHaveAccessibleDescription(
      "+1 We'll text a code.",
    );
  });

  it('works as a controlled input', async () => {
    function Controlled() {
      const [value, setValue] = useState('416');
      return (
        <>
          <PhoneInput
            value={value}
            onValueChange={(digits) => {
              setValue(digits);
            }}
          />
          <output>{value}</output>
        </>
      );
    }
    render(<Controlled />);
    const input = screen.getByLabelText('Mobile number');
    expect(input).toHaveValue('(416');
    await userEvent.type(input, '555');
    expect(screen.getByRole('status')).toHaveTextContent('416555');
  });
});

describe('CodeInput', () => {
  it('is one field with SMS autofill and calls onComplete once full', async () => {
    const onComplete = vi.fn();
    render(<CodeInput onComplete={onComplete} />);
    const input = screen.getByLabelText('Code');
    expect(input).toHaveAttribute('autocomplete', 'one-time-code');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveAccessibleDescription('Enter the 6-digit code we sent you.');
    await userEvent.type(input, '48a2913');
    expect(input).toHaveValue('482913');
    expect(onComplete).toHaveBeenCalledExactlyOnceWith('482913');
  });

  it('accepts a pasted code and ignores extra digits', async () => {
    const onValueChange = vi.fn();
    render(<CodeInput onValueChange={onValueChange} length={4} />);
    const input = screen.getByLabelText('Code');
    await userEvent.click(input);
    await userEvent.paste('12 34 56');
    expect(input).toHaveValue('1234');
    expect(onValueChange).toHaveBeenLastCalledWith('1234');
  });

  it('shows an error with the field', () => {
    render(<CodeInput error="That code didn't work." />);
    expect(screen.getByLabelText('Code')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText("That code didn't work.")).toBeInTheDocument();
  });
});

describe('SearchInput', () => {
  it('clears with the clear button and keeps focus in the field', async () => {
    const onValueChange = vi.fn();
    render(<SearchInput label="Search the menu" onValueChange={onValueChange} />);
    const input = screen.getByRole('searchbox', { name: 'Search the menu' });
    expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument();
    await userEvent.type(input, 'vegan');
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(onValueChange).toHaveBeenLastCalledWith('');
  });
});
