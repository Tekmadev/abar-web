import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { MAX_IMPORT_FILE_BYTES } from '@tekmadev/abar-shared/menu-limits';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeProgress, IMPORT_ID } from '@/test/menu-import-fixture';
import { fakeManagedRestaurant } from '@/test/orders-board-fixture';

import { MenuImportPage, type MenuImportPageProps } from './menu-import-page';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics/client', () => ({ track }));
const actions = vi.hoisted(() => ({
  startMenuImportAction:
    vi.fn<(restaurantId: string, importId: string, files: unknown) => Promise<unknown>>(),
  followMenuImportAction: vi.fn(),
  retryMenuImportAction: vi.fn(),
}));
vi.mock('@/lib/dashboard/import-actions', () => actions);
const sendFiles = vi.hoisted(() => vi.fn());
vi.mock('@/lib/dashboard/import-upload', () => ({ sendFiles }));

const MENU_ID = '5c1d2e3f-4a5b-4c6d-8e7f-000000000001';
const PDF = new File(['menu'], 'Dinner.pdf', { type: 'application/pdf' });
const PHOTO = new File(['photo'], 'drinks.jpg', { type: 'image/jpeg' });
const READ = fakeProgress({
  status: 'needs_review',
  notes: ['The prices on page 2 are blurred.'],
  menus: [
    { id: MENU_ID, name: 'Dinner', items: 33, needs_review: 6 },
    { id: IMPORT_ID, name: 'Lunch', items: 3, needs_review: 0 },
  ],
});
const answer = (progress: ReturnType<typeof fakeProgress>) => ({ ok: true, progress });

beforeEach(() => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:photo' }));
  window.history.replaceState(null, '', '/dashboard/menu/import?restaurant=bella-casa');
  actions.startMenuImportAction.mockResolvedValue({ ok: true, uploads: ['https://storage.test'] });
  actions.followMenuImportAction.mockResolvedValue(answer(fakeProgress()));
  actions.retryMenuImportAction.mockResolvedValue({ ok: true });
  sendFiles.mockResolvedValue({ sent: new Set(), failed: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const page = (props: Partial<MenuImportPageProps> = {}) => (
  <MenuImportPage
    restaurant={fakeManagedRestaurant()}
    links={{ list: '/dashboard/menu', query: '?restaurant=bella-casa' }}
    initial={null}
    {...props}
  />
);
const button = (name: string) => screen.getByRole('button', { name });
const title = (name: string) => screen.findByRole('heading', { level: 1, name });
/** The page's next step is there and has the focus, which it gets just after it is drawn. */
const arrivedAt = async (name: string) => {
  const heading = await title(name);
  await waitFor(() => {
    expect(heading).toHaveFocus();
  });
};
const choose = (...files: File[]) => {
  fireEvent.change(
    screen.getByLabelText(tStaff('menuImport.choose.files'), { selector: 'input' }),
    {
      target: { files },
    },
  );
};
const start = () => userEvent.click(button(tStaff('menuImport.choose.start')));

describe('choosing the files', () => {
  it('lists them, and takes one off again', async () => {
    const user = userEvent.setup();
    render(page());
    expect(screen.queryByRole('button', { name: 'Read my menu' })).not.toBeInTheDocument();
    choose(PDF, PHOTO);
    expect(screen.getByRole('list')).toHaveTextContent('Dinner.pdfPDF, 0.1 MB');
    expect(screen.getByRole('list')).toHaveTextContent('drinks.jpgPhoto, 0.1 MB');
    // A photo this browser cannot draw gets an icon.
    const picture = document.querySelector('img');
    expect(picture).toHaveAttribute('src', 'blob:photo');
    if (picture !== null) fireEvent.error(picture);
    expect(document.querySelector('img')).toBeNull();

    await user.click(button('Remove Dinner.pdf'));
    expect(button('Remove drinks.jpg')).toHaveFocus();
    await user.click(button('Remove drinks.jpg'));
    expect(button(tStaff('menuImport.choose.action'))).toHaveFocus();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('says why a file is left out', () => {
    render(page());
    const large = new File(['x'], 'scan.pdf');
    Object.defineProperty(large, 'size', { value: MAX_IMPORT_FILE_BYTES + 1 });
    choose(new File(['x'], 'menu.docx'), large, new File(['x'], 'song.mp3'), new File([], 'a.pdf'));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('menu.docx');
    expect(alert).toHaveTextContent('25 MB');
    expect(alert).toHaveTextContent('song.mp3');
    expect(alert).toHaveTextContent('a.pdf is empty.');
    choose(PDF);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    choose(...Array.from({ length: 11 }, (_, n) => new File(['x'], `${String(n)}.jpg`)));
    expect(screen.getByRole('alert')).toHaveTextContent('10');
    expect(button(tStaff('menuImport.choose.more'))).toBeDisabled();
  });

  it('takes files that are dropped on it', () => {
    render(page());
    const zone = button(tStaff('menuImport.choose.action')).closest('[class*="rounded-card"]');
    if (zone === null) throw new Error('No place to drop files');
    fireEvent.dragOver(zone);
    expect(zone).toHaveClass('bg-primary-soft');
    fireEvent.dragLeave(zone, { relatedTarget: document.body });
    expect(zone).not.toHaveClass('bg-primary-soft');
    fireEvent.drop(zone, { dataTransfer: { files: [PDF] } });
    expect(button('Remove Dinner.pdf')).toBeInTheDocument();
  });
});

describe('sending them', () => {
  it('shows how far it is, then follows the reading at an address of its own', async () => {
    let report: (share: number) => void = () => undefined;
    let finish: () => void = () => undefined;
    sendFiles.mockImplementation((_files, _addresses, options: { onProgress: typeof report }) => {
      report = options.onProgress;
      return new Promise((resolve) => {
        finish = () => {
          resolve({ sent: new Set(), failed: null });
        };
      });
    });
    render(page());
    choose(PDF, PHOTO);
    await start();
    await waitFor(() => {
      expect(sendFiles).toHaveBeenCalled();
    });
    expect(button(tStaff('menuImport.sending.cancel'))).toHaveFocus();
    act(() => {
      report(0.425);
    });
    expect(screen.getByText('43%')).toBeInTheDocument();
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);

    act(() => {
      finish();
    });
    await arrivedAt(tStaff('menuImport.reading.title'));
    const [restaurantId, importId, files] = actions.startMenuImportAction.mock.calls[0] ?? [];
    expect(restaurantId).toBe(fakeManagedRestaurant().id);
    expect(files).toEqual([
      { name: 'Dinner.pdf', type: 'pdf' },
      { name: 'drinks.jpg', type: 'jpg' },
    ]);
    expect(window.location.search).toBe(`?restaurant=bella-casa&import=${String(importId)}`);
    expect(actions.followMenuImportAction).toHaveBeenCalledWith(importId);
    expect(track).toHaveBeenCalledWith('menu_import_started', {
      restaurant: 'bella-casa',
      files: 2,
      kind: 'mixed',
    });
  });

  it('sends the rest when the owner tries again, as the same import', async () => {
    render(page());
    choose(PDF, PHOTO);
    sendFiles.mockImplementationOnce((files: { id: string }[]) =>
      Promise.resolve({ sent: new Set([files[0]?.id]), failed: files[1] }),
    );
    await start();
    expect(await screen.findByText(/drinks\.jpg/, { selector: '[role=alert] *' })).toBeVisible();
    await start();
    await title(tStaff('menuImport.reading.title'));
    const [first, second] = actions.startMenuImportAction.mock.calls;
    expect(first?.[1]).toBe(second?.[1]);
    expect((sendFiles.mock.calls[1]?.[2] as { sent: Set<string> }).sent.size).toBe(1);
  });

  it('is another import once the files are others', async () => {
    render(page());
    choose(PDF);
    actions.startMenuImportAction.mockResolvedValueOnce({ ok: false, error: 'daily_limit' });
    await start();
    expect(await screen.findByText(/10 menus/)).toBeInTheDocument();
    expect(sendFiles).not.toHaveBeenCalled();
    choose(PHOTO);
    expect(screen.queryByText(/10 menus/)).not.toBeInTheDocument();
    await start();
    await title(tStaff('menuImport.reading.title'));
    const [first, second] = actions.startMenuImportAction.mock.calls;
    expect(first?.[1]).not.toBe(second?.[1]);
  });

  it.each(['busy', 'too_many', 'signed_out', 'unavailable', 'invalid'] as const)(
    'says why it cannot: %s',
    async (error) => {
      render(page());
      choose(PDF);
      actions.startMenuImportAction.mockResolvedValue({ ok: false, error });
      await start();
      expect(await screen.findByRole('alert')).not.toBeEmptyDOMElement();
      expect(button('Read my menu')).toBeInTheDocument();
    },
  );

  it('stops, with the files still there', async () => {
    sendFiles.mockImplementation((_files, _addresses, options: { signal: AbortSignal }) => {
      return new Promise((resolve) => {
        options.signal.addEventListener('abort', () => {
          resolve({ sent: new Set(), failed: null });
        });
      });
    });
    render(page());
    choose(PDF);
    await start();
    await waitFor(() => {
      expect(sendFiles).toHaveBeenCalled();
    });
    await userEvent.click(button(tStaff('menuImport.sending.cancel')));
    expect(await screen.findByRole('button', { name: 'Read my menu' })).toBeInTheDocument();
    expect(button('Remove Dinner.pdf')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(actions.followMenuImportAction).not.toHaveBeenCalled();
  });
});

describe('the reading', () => {
  const next = () => act(() => vi.advanceTimersByTimeAsync(2500));

  it('shows the sections as they are read, then what to check', async () => {
    vi.useFakeTimers();
    render(page({ initial: fakeProgress() }));
    expect(screen.getByRole('status')).toHaveTextContent(tStaff('menuImport.reading.looking'));
    actions.followMenuImportAction.mockResolvedValue(
      answer(
        fakeProgress({
          sections: [
            { name: 'Pizze', read: true },
            { name: 'Drinks', read: false },
          ],
        }),
      ),
    );
    await next();
    expect(screen.getByRole('progressbar')).toHaveAccessibleName(
      tStaff('menuImport.reading.progress'),
    );
    const [pizze, drinks] = screen.getAllByRole('listitem');
    expect(pizze).toHaveTextContent(`Pizze${tStaff('menuImport.reading.read')}`);
    expect(drinks).toHaveTextContent(`Drinks${tStaff('menuImport.reading.waiting')}`);

    actions.followMenuImportAction.mockResolvedValue(answer(READ));
    await next();
    expect(
      screen.getByRole('heading', { level: 1, name: tStaff('menuImport.done.title') }),
    ).toHaveFocus();
    expect(screen.getByText('We read 36 dishes. We are not sure about 6 of them.')).toBeVisible();
    expect(screen.getByText('The prices on page 2 are blurred.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Check 6 dishes: Dinner' })).toHaveAttribute(
      'href',
      `/dashboard/menu/${MENU_ID}?restaurant=bella-casa&show=check`,
    );
    expect(
      screen.getByRole('link', { name: tStaff('menuImport.done.openNamed', { menu: 'Lunch' }) }),
    ).toHaveAttribute('href', `/dashboard/menu/${IMPORT_ID}?restaurant=bella-casa`);
    expect(track).toHaveBeenCalledWith('menu_import_finished', {
      restaurant: 'bella-casa',
      menus: 2,
      dishes: 36,
      to_check: 6,
    });
    const asked = actions.followMenuImportAction.mock.calls.length;
    await next();
    expect(actions.followMenuImportAction).toHaveBeenCalledTimes(asked);
  });

  it('says when the connection is gone, and goes on when it is back', async () => {
    vi.useFakeTimers();
    actions.followMenuImportAction.mockRejectedValue(new Error('offline'));
    render(page({ initial: fakeProgress() }));
    await next();
    expect(screen.queryByText(tStaff('menuImport.reading.offline'))).not.toBeInTheDocument();
    await next();
    expect(screen.getByText(tStaff('menuImport.reading.offline'))).toBeInTheDocument();
    actions.followMenuImportAction.mockResolvedValue(answer(fakeProgress()));
    await next();
    expect(screen.queryByText(tStaff('menuImport.reading.offline'))).not.toBeInTheDocument();
  });

  it('stops asking once the owner is signed out', async () => {
    actions.followMenuImportAction.mockResolvedValue({ ok: false, error: 'signed_out' });
    render(page({ initial: fakeProgress() }));
    expect(await screen.findByText(tStaff('menuImport.start.signed_out'))).toBeInTheDocument();
  });

  it('says when its menus are gone, and starts over', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', `/dashboard/menu/import?import=${IMPORT_ID}`);
    render(page({ initial: { ...READ, menus: [] } }));
    expect(await title(tStaff('menuImport.done.goneTitle'))).toBeInTheDocument();
    await user.click(button(tStaff('menuImport.done.another')));
    await arrivedAt(tStaff('menuImport.title'));
    expect(window.location.search).toBe('');
    expect(actions.followMenuImportAction).not.toHaveBeenCalled();
  });

  it('is sure of everything', () => {
    const menus = [{ id: MENU_ID, name: 'Dinner', items: 1, needs_review: 0 }];
    render(page({ initial: fakeProgress({ status: 'done', menus }) }));
    expect(screen.getByText(/We read 1 dish\./)).toHaveTextContent(tStaff('menuImport.done.sure'));
  });
});

describe('a menu that could not be read', () => {
  const failed = fakeProgress({ status: 'failed', error: 'busy', can_retry: true });

  it('is read again when that can help', async () => {
    const user = userEvent.setup();
    render(page({ initial: failed }));
    expect(screen.getByText(tStaff('menuImport.failed.busy'))).toBeInTheDocument();
    actions.retryMenuImportAction.mockRejectedValueOnce(new Error('offline'));
    await user.click(button(tStaff('menuImport.failed.retry')));
    expect(await screen.findByText(tStaff('menuImport.start.failed'))).toBeInTheDocument();
    await user.click(button(tStaff('menuImport.failed.retry')));
    await arrivedAt(tStaff('menuImport.reading.title'));
    expect(actions.retryMenuImportAction).toHaveBeenCalledWith(IMPORT_ID);
    expect(actions.followMenuImportAction).toHaveBeenCalledWith(IMPORT_ID);
  });

  it('gets other files, with those of before to choose from', async () => {
    const user = userEvent.setup();
    actions.followMenuImportAction.mockResolvedValue(
      answer(fakeProgress({ status: 'failed', error: 'too_long' })),
    );
    render(page());
    choose(PDF);
    await start();
    await arrivedAt(tStaff('menuImport.failed.title'));
    expect(screen.getByText(/40 pages/)).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith('menu_import_failed', {
      restaurant: 'bella-casa',
      reason: 'too_long',
    });
    expect(
      screen.queryByRole('button', { name: tStaff('menuImport.failed.retry') }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: tStaff('menuImport.failed.byHand') })).toHaveAttribute(
      'href',
      '/dashboard/menu?restaurant=bella-casa',
    );
    await user.click(button(tStaff('menuImport.failed.chooseOther')));
    expect(button('Remove Dinner.pdf')).toBeInTheDocument();
    expect(window.location.search).toBe('?restaurant=bella-casa');
  });
});
