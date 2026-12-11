import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { AbarMark } from '@/components/brand/abar-mark';

import { Banner } from './banner';
import { CodeInput } from './code-input';
import { EmptyState } from './empty-state';
import { Modal } from './modal';
import { PhoneInput } from './phone-input';
import { Progress } from './progress';
import { SearchInput } from './search-input';
import { Sheet } from './sheet';
import { Tag } from './tag';
import { ToastProvider, useToast } from './toast';
import { Toggle } from './toggle';

describe('states not covered elsewhere', () => {
  it('AbarMark shows the brand name', () => {
    render(<AbarMark />);
    expect(screen.getByText('Abar')).toBeInTheDocument();
  });

  it('EmptyState works with a title only, at any heading level', () => {
    render(<EmptyState icon={<svg />} title="Nothing here" headingLevel="h1" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Nothing here' })).toBeInTheDocument();
  });

  it('Tag works without an icon', () => {
    const { container } = render(<Tag>Plain</Tag>);
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
  });

  it('Banner shows body text and a custom dismiss label', async () => {
    const onDismiss = vi.fn();
    render(
      <Banner tone="warning" title="Check your menu" onDismiss={onDismiss} dismissLabel="Hide">
        3 items need a look.
      </Banner>,
    );
    expect(screen.getByText('3 items need a look.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('Modal can be controlled and works without a description', () => {
    render(
      <Modal open title="Controlled modal">
        <p>Body</p>
      </Modal>,
    );
    expect(screen.getByRole('dialog', { name: 'Controlled modal' })).not.toHaveAttribute(
      'aria-describedby',
    );
  });

  it('Sheet can be controlled and works without a description', () => {
    render(<Sheet open title="Controlled sheet" />);
    expect(screen.getByRole('dialog', { name: 'Controlled sheet' })).not.toHaveAttribute(
      'aria-describedby',
    );
  });

  it('Sheet shows a description', () => {
    render(<Sheet open title="Item" description="Tomato and basil." />);
    expect(screen.getByRole('dialog', { name: 'Item' })).toHaveAccessibleDescription(
      'Tomato and basil.',
    );
  });

  it('PhoneInput shows error and disabled states', () => {
    render(
      <>
        <PhoneInput label="Error phone" error="Too short." defaultValue="416" />
        <PhoneInput label="Disabled phone" disabled defaultValue="4165550182" />
      </>,
    );
    expect(screen.getByLabelText('Error phone')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Disabled phone')).toBeDisabled();
  });

  it('CodeInput tracks focus and works when controlled', async () => {
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    render(<CodeInput value="12" onFocus={onFocus} onBlur={onBlur} disabled={false} />);
    const input = screen.getByLabelText('Code');
    await userEvent.click(input);
    expect(onFocus).toHaveBeenCalledOnce();
    await userEvent.tab();
    expect(onBlur).toHaveBeenCalledOnce();
    expect(input).toHaveValue('12');
  });

  it('CodeInput can be disabled', () => {
    render(<CodeInput disabled defaultValue="123456" />);
    expect(screen.getByLabelText('Code')).toBeDisabled();
  });

  it('SearchInput can be controlled and show its label', async () => {
    const onValueChange = vi.fn();
    render(
      <SearchInput
        showLabel
        value="soup"
        onValueChange={onValueChange}
        placeholder="Find a dish"
      />,
    );
    expect(screen.getByText('Search')).not.toHaveClass('sr-only');
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onValueChange).toHaveBeenCalledWith('');
  });

  it('Toggle can be disabled', () => {
    render(<Toggle label="Disabled toggle" disabled defaultChecked />);
    expect(screen.getByRole('switch', { name: 'Disabled toggle' })).toBeDisabled();
  });

  it('Progress can hide its label', () => {
    render(<Progress label="Hidden" value={50} hideLabel size="thin" />);
    expect(screen.queryByText('Hidden')).not.toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Hidden' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
  });
});

function DangerToast() {
  const { toast, dismiss } = useToast();
  return (
    <>
      <button
        type="button"
        onClick={() => toast({ title: 'Could not save', tone: 'danger', duration: 1000 })}
      >
        Fail
      </button>
      <button
        type="button"
        onClick={() => {
          dismiss(9999);
        }}
      >
        Dismiss unknown
      </button>
    </>
  );
}

describe('Toast states', () => {
  it('shows a danger toast without an action and ignores unknown ids', async () => {
    render(
      <ToastProvider>
        <DangerToast />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Fail' }));
    expect(await screen.findByText('Could not save')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss unknown' }));
    expect(screen.getByText('Could not save')).toBeInTheDocument();
  });
});

function ManyToasts() {
  const { toast } = useToast();
  return (
    <button
      type="button"
      onClick={() => {
        for (const n of [1, 2, 3, 4]) toast({ title: `Toast ${String(n)}` });
      }}
    >
      Many
    </button>
  );
}

describe('Toast queue', () => {
  it('keeps at most three toasts, dropping the oldest', async () => {
    render(
      <ToastProvider>
        <ManyToasts />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Many' }));
    expect(await screen.findByText('Toast 4')).toBeInTheDocument();
    expect(screen.getByText('Toast 2')).toBeInTheDocument();
    expect(screen.queryByText('Toast 1')).not.toBeInTheDocument();
  });

  it('loads nothing until the first toast', () => {
    render(
      <ToastProvider>
        <p>Page</p>
      </ToastProvider>,
    );
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });
});
