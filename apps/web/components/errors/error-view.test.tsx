import { t } from '@tekmadev/abar-shared/copy';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import ErrorPage from '@/app/error';

vi.mock('@/lib/report-error', () => ({ reportError: vi.fn() }));
const { reportError } = await import('@/lib/report-error');

describe('error page', () => {
  it('reports the error and offers a retry', async () => {
    const retry = vi.fn();
    const error = new Error('boom');
    render(<ErrorPage error={error} retry={retry} />);
    expect(reportError).toHaveBeenCalledWith(error);
    expect(
      await screen.findByRole('heading', { level: 1, name: t('errors.generic') }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t('common.retry') }));
    expect(retry).toHaveBeenCalledOnce();
  });
});
