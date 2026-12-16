import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { TeamAccessFormState } from '@/lib/access/state';

const enterTeamAccessAction =
  vi.fn<(previous: TeamAccessFormState, formData: FormData) => Promise<TeamAccessFormState>>();
vi.mock('@/lib/access/action', () => ({ enterTeamAccessAction }));

const { TeamAccessForm, TeamAccessFormView } = await import('./team-access-form');

function codeField() {
  return screen.getByLabelText(tStaff('access.codeLabel'));
}

describe('TeamAccessFormView', () => {
  it('asks for the code in a password field a password manager can fill', () => {
    render(<TeamAccessFormView state={{ status: 'idle' }} />);
    expect(screen.getByText(tStaff('access.body', { days: 30 }))).toBeInTheDocument();
    const field = codeField();
    expect(field).toHaveAttribute('type', 'password');
    expect(field).toHaveAttribute('name', 'code');
    expect(field).toHaveAttribute('autocomplete', 'current-password');
    expect(field).toHaveAttribute('autocapitalize', 'none');
    expect(field).toHaveAttribute('maxlength', '200');
    expect(field).toBeRequired();
    expect(field).not.toHaveFocus();
    expect(screen.getByRole('button', { name: tStaff('access.submit') })).toHaveAttribute(
      'type',
      'submit',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('marks the field for a wrong code and puts focus back on it', () => {
    render(<TeamAccessFormView state={{ status: 'wrong' }} />);
    const field = codeField();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(tStaff('access.wrong'));
    expect(field).toHaveFocus();
  });

  it('asks for the code when the field was empty', () => {
    render(<TeamAccessFormView state={{ status: 'empty' }} />);
    expect(codeField()).toHaveAccessibleDescription(t('errors.required'));
  });

  it('explains too many tries', () => {
    render(<TeamAccessFormView state={{ status: 'rate_limited' }} />);
    expect(screen.getByRole('status')).toHaveTextContent(tStaff('access.rateLimitedTitle'));
    expect(screen.getByRole('status')).toHaveTextContent(tStaff('access.rateLimitedBody'));
    expect(codeField()).not.toHaveAttribute('aria-invalid');
  });

  it('says when team access is off, or when the server failed', () => {
    const { unmount } = render(<TeamAccessFormView state={{ status: 'off' }} />);
    expect(screen.getByRole('status')).toHaveTextContent(tStaff('access.off'));
    unmount();
    render(<TeamAccessFormView state={{ status: 'error' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent(t('errors.generic'));
  });

  it('shows the button busy while the code is on its way', () => {
    render(<TeamAccessFormView state={{ status: 'idle' }} pending />);
    // While busy, the button says "Loading" to screen readers.
    expect(screen.getByRole('button')).toHaveAttribute('aria-busy', 'true');
  });
});

describe('TeamAccessForm', () => {
  it('sends the code to the server action and shows its answer', async () => {
    enterTeamAccessAction.mockResolvedValue({ status: 'wrong' });
    render(<TeamAccessForm />);
    await userEvent.type(codeField(), 'not-the-code');
    await userEvent.click(screen.getByRole('button', { name: tStaff('access.submit') }));

    await waitFor(() => {
      expect(codeField()).toHaveAccessibleDescription(tStaff('access.wrong'));
    });
    expect(enterTeamAccessAction).toHaveBeenCalledOnce();
    const [previous, formData] = enterTeamAccessAction.mock.calls[0] ?? [];
    expect(previous).toEqual({ status: 'idle' });
    expect(formData?.get('code')).toBe('not-the-code');
    // React empties the field after the answer; focus is back in it for the next try.
    expect(codeField()).toHaveValue('');
    expect(codeField()).toHaveFocus();
  });
});
