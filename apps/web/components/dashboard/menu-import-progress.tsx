'use client';

import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import type { MenuImportProgress } from '@tekmadev/abar-shared/schemas';
import { Circle, CircleCheck } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { BrandLoader } from '@/components/brand/brand-loader';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { TextButton, textButtonVariants } from '@/components/ui/text-button';
import { cn } from '@/lib/cn';
import { retryMenuImportAction } from '@/lib/dashboard/import-actions';
import { canReadAgain, sectionsRead } from '@/lib/dashboard/import-flow';
import { menuAnswer } from '@/lib/dashboard/menu-flow';

import type { MenuLinks } from './dashboard-area';
import { importErrorText, importStartProblemText } from './menu-words';

/** An import after its files are sent: being read, done, or failed. */

function Heading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex max-w-xl flex-col gap-1">
      <h1
        tabIndex={-1}
        data-import-focus
        className="font-heading text-h1 text-balance text-ink focus-visible:outline-none"
      >
        {title}
      </h1>
      <div className="text-body text-pretty text-muted">{children}</div>
    </div>
  );
}

/** The sections of the menu appear once Claude has found them, and fill in as they are read. */
export function ImportReading({
  progress,
  offline,
}: {
  /** Null until the first answer. */
  progress: MenuImportProgress | null;
  offline: boolean;
}) {
  const sections = progress?.sections ?? [];
  return (
    <>
      <Heading title={tStaff('menuImport.reading.title')}>
        <p>{tStaff('menuImport.reading.body')}</p>
      </Heading>
      {offline ? <Banner tone="warning" title={tStaff('menuImport.reading.offline')} /> : null}
      <div className="flex flex-col gap-5 rounded-card bg-surface p-4 ring-line sm:p-6">
        {progress === null || sections.length === 0 ? (
          <div className="flex items-center gap-4">
            <BrandLoader size="sm" label={tStaff('menuImport.reading.looking')} />
            <p aria-hidden="true" className="text-body text-ink">
              {tStaff('menuImport.reading.looking')}
            </p>
          </div>
        ) : (
          <>
            <Progress
              showValue
              label={tStaff('menuImport.reading.progress')}
              value={sectionsRead(progress)}
              max={sections.length}
            />
            <ul
              aria-label={tStaff('menuImport.reading.sections')}
              className="grid gap-x-8 sm:grid-cols-2"
            >
              {sections.map(({ name, read }, index) => (
                <li
                  key={`${String(index)}-${name}`}
                  className="flex items-center gap-3 border-t border-line py-3"
                >
                  {read ? (
                    <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-success" />
                  ) : (
                    <Circle aria-hidden="true" className="size-5 shrink-0 text-muted" />
                  )}
                  <span
                    className={cn(
                      'min-w-0 text-body wrap-anywhere transition-colors duration-(--abar-duration-slow) ease-move',
                      read ? 'font-semibold text-ink' : 'text-muted',
                    )}
                  >
                    {name}
                  </span>
                  <span className="sr-only">
                    {tStaff(read ? 'menuImport.reading.read' : 'menuImport.reading.waiting')}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

/** The drafts are there: what to check in each. */
export function ImportDone({
  progress: { menus, notes },
  links,
  onAnother,
}: {
  progress: MenuImportProgress;
  links: MenuLinks;
  onAnother: () => void;
}) {
  if (menus.length === 0) {
    return (
      <>
        <Heading title={tStaff('menuImport.done.goneTitle')}>
          <p>{tStaff('menuImport.done.goneBody')}</p>
        </Heading>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Button asChild>
            <a href={`${links.list}${links.query}`}>{tStaff('menuImport.done.menusLink')}</a>
          </Button>
          <TextButton size="touch" onClick={onAnother}>
            {tStaff('menuImport.done.another')}
          </TextButton>
        </div>
      </>
    );
  }
  const dishes = menus.reduce((sum, menu) => sum + menu.items, 0);
  const toCheck = menus.reduce((sum, menu) => sum + menu.needs_review, 0);
  return (
    <>
      <Heading title={tStaff('menuImport.done.title')}>
        <p>
          {tStaffPlural('menuImport.done.dishes', dishes)}{' '}
          {toCheck === 0
            ? tStaff('menuImport.done.sure')
            : tStaffPlural('menuImport.done.toCheck', toCheck)}
        </p>
      </Heading>
      <ul
        aria-label={tStaff('menuImport.done.menus')}
        className="flex flex-col divide-y divide-line rounded-card bg-surface ring-line"
      >
        {menus.map((menu) => {
          const query = new URLSearchParams(links.query);
          if (menu.needs_review > 0) query.set('show', 'check');
          const search = query.toString();
          return (
            <li
              key={menu.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:p-5"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2 className="font-heading text-h3 wrap-anywhere text-ink">{menu.name}</h2>
                <p className="text-small text-muted">
                  {tStaffPlural('menuPage.dishes', menu.items)}
                </p>
              </div>
              <Button
                asChild
                variant={menu.needs_review > 0 || toCheck === 0 ? 'primary' : 'secondary'}
                className="shrink-0"
              >
                <a
                  href={`${links.list}/${menu.id}${search === '' ? '' : `?${search}`}`}
                  aria-label={
                    menu.needs_review > 0
                      ? `${tStaffPlural('menuImport.done.check', menu.needs_review)}: ${menu.name}`
                      : tStaff('menuImport.done.openNamed', { menu: menu.name })
                  }
                >
                  {menu.needs_review > 0
                    ? tStaffPlural('menuImport.done.check', menu.needs_review)
                    : tStaff('menuImport.done.open')}
                </a>
              </Button>
            </li>
          );
        })}
      </ul>
      <ImportNotes title={tStaff('menuImport.done.notes')} notes={notes} />
      <TextButton size="touch" className="self-start" onClick={onAnother}>
        {tStaff('menuImport.done.another')}
      </TextButton>
    </>
  );
}

/** What the reader says about the files, in its own words. */
export function ImportNotes({ title, notes }: { title: string; notes: readonly string[] }) {
  if (notes.length === 0) return null;
  return (
    <Banner title={title}>
      <ul className="flex flex-col gap-1">
        {notes.map((note) => (
          <li key={note} className="text-pretty wrap-anywhere">
            {note}
          </li>
        ))}
      </ul>
    </Banner>
  );
}

/** Why a menu could not be read, and the ways on. */
export function ImportFailed({
  progress,
  links,
  onRetried,
  onOther,
}: {
  progress: MenuImportProgress;
  links: MenuLinks;
  /** The same files are being read again. */
  onRetried: () => void;
  onOther: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const again = canReadAgain(progress);

  const retry = async () => {
    setBusy(true);
    setProblem(null);
    const result = await menuAnswer(retryMenuImportAction(progress.id));
    setBusy(false);
    if (result.ok) onRetried();
    else
      setProblem(importStartProblemText(result.error === 'not_found' ? 'invalid' : result.error));
  };

  return (
    <>
      <Heading title={tStaff('menuImport.failed.title')}>
        <p>{importErrorText(progress.error ?? 'unreadable')}</p>
      </Heading>
      {problem === null ? null : <Banner tone="danger" title={problem} />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {again ? (
          <Button loading={busy} onClick={() => void retry()}>
            {tStaff('menuImport.failed.retry')}
          </Button>
        ) : null}
        <Button variant={again ? 'secondary' : 'primary'} disabled={busy} onClick={onOther}>
          {tStaff('menuImport.failed.chooseOther')}
        </Button>
        <a
          href={`${links.list}${links.query}`}
          className={cn(textButtonVariants({ size: 'touch' }), 'px-1')}
        >
          {tStaff('menuImport.failed.byHand')}
        </a>
      </div>
    </>
  );
}
