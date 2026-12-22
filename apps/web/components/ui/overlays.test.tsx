import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type SubmitEvent, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Modal, ModalClose } from './modal';
import { Sheet } from './sheet';
import { ToastProvider, useToast } from './toast';

describe('Modal', () => {
  it('opens from its trigger, names itself and closes with the close button', async () => {
    render(
      <Modal
        trigger={<button type="button">Pause</button>}
        title="Pause this offer?"
        description="Guests won't see it."
        actions={
          <ModalClose asChild>
            <button type="button">Cancel</button>
          </ModalClose>
        }
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    const dialog = screen.getByRole('dialog', { name: 'Pause this offer?' });
    expect(dialog).toHaveAccessibleDescription("Guests won't see it.");
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('is a form with its fields and buttons in it, the main action last', async () => {
    const onSubmit = vi.fn((event: SubmitEvent) => {
      event.preventDefault();
    });
    render(
      <Modal
        defaultOpen
        title="Edit section"
        onSubmit={onSubmit}
        aside={<button type="button">Delete section</button>}
        actions={
          <>
            <button type="button">Cancel</button>
            <button type="submit">Save</button>
          </>
        }
      >
        <input aria-label="Name" />
      </Modal>,
    );
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      '',
      'Delete section',
      'Cancel',
      'Save',
    ]);
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Starters{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });
});

describe('Sheet', () => {
  it('opens and closes with Escape', async () => {
    const onOpenChange = vi.fn();
    render(
      <Sheet
        trigger={<button type="button">Details</button>}
        title="Margherita"
        onOpenChange={onOpenChange}
        footer={<p>Footer</p>}
      >
        <p>Tomato and basil.</p>
      </Sheet>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(screen.getByRole('dialog', { name: 'Margherita' })).toHaveTextContent(
      'Tomato and basil.',
    );
    await userEvent.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('gives focus back to what opened it, without a trigger (a menu row)', async () => {
    function Row() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
            }}
          >
            Margherita, $18
          </button>
          <Sheet open={open} onOpenChange={setOpen} title="Margherita">
            <button type="button">Classic</button>
          </Sheet>
        </>
      );
    }
    render(<Row />);
    const row = screen.getByRole('button', { name: 'Margherita, $18' });
    row.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = screen.getByRole('dialog', { name: 'Margherita' });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => {
      expect(row).toHaveFocus();
    });
  });
});

function ToastDemo({ onUndo }: { onUndo: () => void }) {
  const { toast } = useToast();
  return (
    <button
      type="button"
      onClick={() =>
        toast({
          title: 'Item removed',
          tone: 'success',
          description: 'From your order.',
          action: { label: 'Undo', altText: 'Undo removing the item', onAction: onUndo },
        })
      }
    >
      Remove
    </button>
  );
}

describe('Toast', () => {
  it('shows a toast with an undo action', async () => {
    const onUndo = vi.fn();
    render(
      <ToastProvider>
        <ToastDemo onUndo={onUndo} />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('Item removed')).toBeInTheDocument();
    expect(screen.getByText('From your order.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledOnce();
  });

  it('can be dismissed', async () => {
    render(
      <ToastProvider>
        <ToastDemo onUndo={() => undefined} />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    await waitFor(() => {
      expect(screen.queryByText('Item removed')).not.toBeInTheDocument();
    });
  });

  it('must be used inside the provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<ToastDemo onUndo={() => undefined} />)).toThrow(/ToastProvider/);
  });
});
