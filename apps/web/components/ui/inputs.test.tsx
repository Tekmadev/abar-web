import { t } from '@tekmadev/abar-shared/copy';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactElement, useState } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { REWARD_CODE_KIND } from '@/lib/redeem/reward-code-kind';

import { CodeInput } from './code-input';
import { MoneyInput } from './money-input';
import { PhoneInput } from './phone-input';
import { SearchInput } from './search-input';
import { SelectInput } from './select-input';
import { TextArea } from './text-area';
import { TextInput } from './text-input';
import { TimeInput } from './time-input';
import { usePageLive } from './typed-before-hydration';

describe('MoneyInput', () => {
  function Bill({ error }: { error?: string }) {
    const [value, setValue] = useState('');
    return (
      <MoneyInput
        label="Bill"
        currency="CAD"
        value={value}
        onValueChange={setValue}
        error={error}
      />
    );
  }

  it('takes an amount, whatever is typed around it, with the number pad', async () => {
    render(<Bill />);
    const input = screen.getByLabelText('Bill');
    expect(input).toHaveAttribute('inputmode', 'decimal');
    expect(screen.getByText('$')).toHaveAttribute('aria-hidden', 'true');
    await userEvent.type(input, '$64,957 CAD');
    expect(input).toHaveValue('64.95');
  });

  it('says what is wrong with it', () => {
    render(<Bill error="Enter a bill of up to $5,000." />);
    expect(screen.getByLabelText('Bill')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Bill')).toHaveAccessibleDescription(
      'Enter a bill of up to $5,000.',
    );
  });
});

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

describe('TextArea', () => {
  it('links the label, hint and error, and marks an optional field', () => {
    render(
      <TextArea
        label="Notes for the kitchen"
        hint="For allergies, also tell your server."
        error="Please fill this in."
        optional
      />,
    );
    const area = screen.getByRole('textbox', { name: /Notes for the kitchen/ });
    expect(area.tagName).toBe('TEXTAREA');
    expect(area).toHaveAttribute('rows', '3');
    expect(area).toHaveAttribute('aria-invalid', 'true');
    expect(area).toHaveAccessibleDescription(
      'Please fill this in. For allergies, also tell your server.',
    );
    expect(screen.getByText(`(${t('common.optional')})`)).toBeInTheDocument();
  });

  it('takes typing and its limit', async () => {
    const user = userEvent.setup();
    render(<TextArea label="Notes" maxLength={5} />);
    const area = screen.getByRole('textbox', { name: 'Notes' });
    expect(area).not.toHaveAttribute('aria-describedby');
    await user.type(area, 'No onions');
    expect(area).toHaveValue('No on');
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

  it('takes another kind of code, and says when a character cannot be in it', async () => {
    const onComplete = vi.fn();
    const onRejected = vi.fn();
    render(
      <CodeInput
        label="Reward code"
        kind={REWARD_CODE_KIND}
        onComplete={onComplete}
        onRejected={onRejected}
      />,
    );
    const input = screen.getByLabelText('Reward code');
    expect(input).toHaveAttribute('inputmode', 'text');
    expect(input).toHaveAttribute('autocomplete', 'off');
    await userEvent.type(input, 'k7m-');
    expect(input).toHaveValue('K7M');
    expect(onRejected).not.toHaveBeenCalled();
    await userEvent.type(input, 'o');
    expect(input).toHaveValue('K7M');
    expect(onRejected).toHaveBeenCalledOnce();
    await userEvent.type(input, '4xp');
    expect(onComplete).toHaveBeenCalledExactlyOnceWith('K7M4XP');
  });

  it('starts over when someone types on after a refused code', async () => {
    const onComplete = vi.fn();
    const { rerender } = render(<CodeInput onComplete={onComplete} />);
    const input = screen.getByLabelText('Code');
    await userEvent.type(input, '111222');
    rerender(<CodeInput onComplete={onComplete} error="That code didn't work." />);
    await userEvent.type(input, '3');
    expect(input).toHaveValue('3');
    // Pasting over a full code checks the new one.
    await userEvent.clear(input);
    await userEvent.type(input, '333444');
    await userEvent.paste('555666');
    expect(input).toHaveValue('555666');
    expect(onComplete.mock.calls).toEqual([['111222'], ['333444'], ['555666']]);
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

describe('text typed before the page is live', () => {
  // Server-renders a field, types into it as a diner would while the scripts load, then lets
  // React take over the page.
  async function typeBeforeHydration(element: ReactElement, typed: string) {
    const container = document.createElement('div');
    container.innerHTML = renderToString(element);
    document.body.append(container);
    const input = container.querySelector('input');
    if (input === null) throw new Error('no input rendered');
    input.value = typed;
    let root: Root | undefined;
    await act(async () => {
      root = hydrateRoot(container, element);
      await Promise.resolve();
    });
    return {
      input,
      cleanup: () => {
        act(() => root?.unmount());
        container.remove();
      },
    };
  }

  it('reaches the search state, so the menu filters', async () => {
    const onValueChange = vi.fn();
    const { input, cleanup } = await typeBeforeHydration(
      <SearchInput label="Search the menu" onValueChange={onValueChange} />,
      'gnocchi',
    );
    expect(onValueChange).toHaveBeenCalledWith('gnocchi');
    expect(input).toHaveValue('gnocchi');
    expect(screen.getByRole('button', { name: t('fields.clearSearch') })).toBeInTheDocument();
    cleanup();
  });

  it('reaches the phone state, formatted, with its E.164 number', async () => {
    const onValueChange = vi.fn();
    const { input, cleanup } = await typeBeforeHydration(
      <PhoneInput onValueChange={onValueChange} />,
      '4165550123',
    );
    expect(onValueChange).toHaveBeenCalledWith('4165550123', '+14165550123');
    expect(input).toHaveValue('(416) 555-0123');
    cleanup();
  });

  it('reaches the state of a list, and stays picked', async () => {
    const onPick = vi.fn();
    function Province() {
      const [province, setProvince] = useState('ON');
      return (
        <SelectInput
          label="Province"
          value={province}
          hint={province === 'QC' ? 'No orders yet' : undefined}
          onChange={(event) => {
            onPick(event.target.value);
            setProvince(event.target.value);
          }}
        >
          <option value="ON">Ontario</option>
          <option value="QC">Quebec</option>
        </SelectInput>
      );
    }
    const container = document.createElement('div');
    container.innerHTML = renderToString(<Province />);
    document.body.append(container);
    const select = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Province' });
    select.value = 'QC';
    let root: Root | undefined;
    await act(async () => {
      root = hydrateRoot(container, <Province />);
      await Promise.resolve();
    });
    expect(onPick).toHaveBeenCalledExactlyOnceWith('QC');
    expect(select).toHaveValue('QC');
    expect(select).toHaveAccessibleDescription('No orders yet');
    act(() => root?.unmount());
    container.remove();
  });

  it('says nothing for a list nobody touched', () => {
    const onChange = vi.fn();
    render(
      <SelectInput label="Province" value="QC" onChange={onChange}>
        <option value="ON">Ontario</option>
        <option value="QC">Quebec</option>
      </SelectInput>,
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it('cannot be a time yet: the field waits for the page', () => {
    const time = <TimeInput aria-label="Opens" value="11:00" onChange={vi.fn()} />;
    expect(renderToString(time)).toMatch(/readonly/i);
    render(time);
    expect(screen.getByLabelText('Opens')).not.toHaveAttribute('readonly');
  });

  it('is not live on the server, and is live once React takes over', async () => {
    function SendButton() {
      return (
        <button type="button" disabled={!usePageLive()}>
          Send code
        </button>
      );
    }
    expect(renderToString(<SendButton />)).toContain('disabled');
    const { cleanup } = await typeBeforeHydration(
      <>
        <PhoneInput />
        <SendButton />
      </>,
      '4165550123',
    );
    expect(screen.getByRole('button', { name: 'Send code' })).toBeEnabled();
    cleanup();
  });

  it('changes nothing when nothing was typed', async () => {
    const onValueChange = vi.fn();
    const { cleanup } = await typeBeforeHydration(
      <SearchInput label="Search the menu" defaultValue="pasta" onValueChange={onValueChange} />,
      'pasta',
    );
    expect(onValueChange).not.toHaveBeenCalled();
    cleanup();
  });
});
