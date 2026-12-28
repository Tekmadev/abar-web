import { t } from '@tekmadev/abar-shared/copy';
import { tAccountDeletion } from '@tekmadev/abar-shared/copy/account-deletion';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const track = vi.fn();
vi.mock('@/lib/analytics/client', () => ({
  track: (...args: unknown[]) => {
    track(...args);
  },
}));
const actions = vi.hoisted(() => ({
  sendDeletionCodeAction: vi.fn(),
  verifyDeletionCodeAction: vi.fn(),
  checkDeletionAction: vi.fn(),
  deleteAccountAction: vi.fn(),
  keepAccountAction: vi.fn(),
}));
vi.mock('@/lib/account/deletion-actions', () => actions);

const { DeleteAccount } = await import('./delete-account');

const FACTS = 'What goes and what stays';
const button = (name: string) => screen.getByRole('button', { name });
const title = (name: string) => screen.findByRole('heading', { level: 1, name });

/** Types the number and the code; the page then shows what the action answers. */
async function confirmNumber(next: unknown) {
  actions.sendDeletionCodeAction.mockResolvedValue({ ok: true });
  actions.verifyDeletionCodeAction.mockResolvedValue({ ok: true, next });
  const user = userEvent.setup();
  render(
    <DeleteAccount
      words={{
        title: tAccountDeletion('title'),
        body: tAccountDeletion('body'),
        signInAgain: tAccountDeletion('signInAgain'),
      }}
      facts={<p>{FACTS}</p>}
      help={null}
      email="hello@example.com"
    />,
  );
  await user.type(screen.getByLabelText(new RegExp(t('fields.mobileNumber'))), '4165550123');
  await user.click(button(t('signIn.sendCode')));
  await user.type(await screen.findByLabelText(new RegExp(t('fields.code'))), '123456');
  return user;
}
const confirm = { step: 'confirm', account: { rewards: 0, restaurants_with_points: 0 } };

beforeEach(() => {
  vi.resetAllMocks();
});

describe('DeleteAccount', () => {
  it('asks once more, names the number, and lists nothing where there is nothing to lose', async () => {
    const user = await confirmNumber(confirm);
    expect(await title(tAccountDeletion('confirm.title'))).toHaveFocus();
    expect(screen.getByText(/\+1 \(416\) 555-0123/)).toBeVisible();
    expect(screen.queryByText(tAccountDeletion('confirm.lose'))).toBeNull();
    expect(screen.getByText(FACTS)).toBeVisible();
    expect(actions.deleteAccountAction).not.toHaveBeenCalled();

    actions.deleteAccountAction.mockResolvedValue({ ok: true, next: { step: 'done' } });
    await user.click(button(tAccountDeletion('confirm.delete')));
    expect(await title(tAccountDeletion('done.title'))).toHaveFocus();
    expect(screen.queryByText(FACTS)).toBeNull();
    expect(track).toHaveBeenCalledWith('account_deleted', {});
  });

  it('goes back to the number, and says why, when the code is too long ago', async () => {
    const user = await confirmNumber(confirm);
    actions.deleteAccountAction.mockResolvedValue({ ok: true, next: { step: 'number' } });
    await user.click(
      await screen.findByRole('button', { name: tAccountDeletion('confirm.delete') }),
    );
    expect(await title(tAccountDeletion('title'))).toHaveFocus();
    expect(screen.getByText(tAccountDeletion('signInAgain'))).toBeVisible();
    expect(track).not.toHaveBeenCalled();
  });

  it('stays, and can be tried again, when it fails or the phone is offline', async () => {
    const user = await confirmNumber(confirm);
    actions.deleteAccountAction.mockResolvedValueOnce({ ok: false });
    await user.click(
      await screen.findByRole('button', { name: tAccountDeletion('confirm.delete') }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(tAccountDeletion('failed'));
    actions.deleteAccountAction.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await user.click(button(tAccountDeletion('confirm.delete')));
    expect(await screen.findByRole('alert')).toHaveTextContent(tAccountDeletion('failed'));
    expect(button(tAccountDeletion('confirm.delete'))).toBeEnabled();
  });

  it('keeps the account and leaves', async () => {
    const user = await confirmNumber(confirm);
    actions.keepAccountAction.mockResolvedValue(undefined);
    await user.click(await screen.findByRole('button', { name: tAccountDeletion('confirm.keep') }));
    expect(actions.keepAccountAction).toHaveBeenCalledOnce();
    expect(actions.deleteAccountAction).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith('/');
  });

  it('says that an order is still in the way, and moves on once it is not', async () => {
    const blocked = { step: 'blocked', reason: 'order_open' };
    const user = await confirmNumber(blocked);
    expect(await title(tAccountDeletion('blocked.order_open.title'))).toHaveFocus();
    expect(screen.queryByRole('button', { name: tAccountDeletion('confirm.delete') })).toBeNull();
    actions.checkDeletionAction.mockResolvedValueOnce({ ok: true, next: blocked });
    await user.click(button(tAccountDeletion('blocked.again')));
    expect(await screen.findByText(tAccountDeletion('blocked.still'))).toBeVisible();
    actions.checkDeletionAction.mockResolvedValueOnce({ ok: true, next: confirm });
    await user.click(button(tAccountDeletion('blocked.again')));
    expect(await title(tAccountDeletion('confirm.title'))).toHaveFocus();
  });

  it('tells whoever runs a restaurant where to write', async () => {
    await confirmNumber({ step: 'blocked', reason: 'restaurant' });
    expect(await screen.findByText(/hello@example\.com/)).toBeVisible();
    expect(screen.queryByRole('button', { name: tAccountDeletion('blocked.again') })).toBeNull();
  });
});
