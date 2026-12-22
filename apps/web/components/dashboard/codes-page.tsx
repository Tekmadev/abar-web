'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { MAX_TABLES } from '@tekmadev/abar-shared/opening';
import type {
  ManagedRestaurant,
  RestaurantOpening,
  RestaurantTable,
} from '@tekmadev/abar-shared/schemas';
import { Plus, Printer } from 'lucide-react';
import { type ReactNode, type SubmitEvent, useEffect, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { TextButton, textButtonVariants } from '@/components/ui/text-button';
import { usePageLive } from '@/components/ui/typed-before-hydration';
import { track } from '@/lib/analytics/client';
import { addCounterCodeAction, addTablesAction } from '@/lib/dashboard/opening-actions';
import {
  cardContent,
  type CardRestaurant,
  countOf,
  firstTables,
  openingAnswer,
  type OpeningProblem,
  printedCodes,
  tableName,
  tablesProblem,
} from '@/lib/dashboard/opening-flow';

import { AddTablesModal, EditTableModal } from './codes-forms';
import { SetupTextField } from './setup-parts';
import { TableCard } from './table-card';

/** What just happened, or why nothing did. */
type Notice =
  | { kind: 'added'; count: number }
  | { kind: 'renamed' | 'removed'; table: string }
  | { kind: 'failed'; problem: OpeningProblem };

function noticeText(notice: Notice): string {
  if (notice.kind === 'failed') return tablesProblem(notice.problem);
  if (notice.kind !== 'added') return tStaff(`codesPage.${notice.kind}`, { table: notice.table });
  return notice.count === 0
    ? tStaff('codesPage.nothingNew')
    : tStaffPlural('codesPage.added', notice.count);
}

/** A window that is open, or the last one while it fades. `turn` makes each opening a fresh form. */
interface Opened {
  table: RestaurantTable | null;
  open: boolean;
  turn: number;
}

export interface CodesPageViewProps {
  restaurant: ManagedRestaurant;
  opening: RestaurantOpening;
  /** What every card has on it. */
  card: CardRestaurant;
  /** The logo's address, for the card on the page. */
  logo: string | null;
  hrefs: { codes: string; setup: string };
}

/**
 * C4: a restaurant's tables, each with the code guests scan, and the cards to print. `opening` is
 * what the server read; every change reads it again (`lib/dashboard/opening-actions.ts`).
 */
export function CodesPageView({ restaurant, opening, card, logo, hrefs }: CodesPageViewProps) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [adding, setAdding] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The button or the row that had the focus may be gone.
    if (notice !== null) noticeRef.current?.focus();
  }, [notice]);

  const show = (table: RestaurantTable | null) => {
    setNotice(null);
    setOpened((last) => ({ table, open: true, turn: (last?.turn ?? 0) + 1 }));
  };
  const close = () => {
    setOpened((last) => (last === null ? null : { ...last, open: false }));
  };

  const { tables, counter } = opening;
  /** Adds tables, says how many are new, and answers with what went wrong, if anything. */
  const add = async (labels: readonly string[]): Promise<OpeningProblem | null> => {
    const result = await openingAnswer(addTablesAction(restaurant.id, labels));
    if (!result.ok) return result.error;
    const count = result.opening.tables.length - tables.length;
    if (count > 0) {
      track('tables_added', { restaurant: restaurant.slug, added: count });
    }
    setNotice({ kind: 'added', count });
    return null;
  };
  const addCounter = async () => {
    if (adding) return;
    setAdding(true);
    setNotice(null);
    const result = await openingAnswer(addCounterCodeAction(restaurant.id));
    setAdding(false);
    if (result.ok) track('counter_code_added', { restaurant: restaurant.slug });
    else setNotice({ kind: 'failed', problem: result.error });
  };

  const printed = printedCodes(opening);
  const file = (kind: 'print' | 'picture', code?: string) =>
    `${hrefs.codes}/${kind}?restaurant=${restaurant.slug}${code === undefined ? '' : `&code=${code}`}`;
  const countPrint = (codes: number) => {
    track('codes_printed', { restaurant: restaurant.slug, codes });
  };

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex max-w-xl flex-col gap-1">
          <h1 className="font-heading text-h1 text-ink">{tStaff('codesPage.title')}</h1>
          <p className="text-body text-pretty text-muted">
            {tStaff(opening.takes_orders ? 'codesPage.body' : 'codesPage.bodyNoOrders')}
          </p>
        </div>
        {printed.length === 0 ? null : (
          <div className="shrink-0">
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Plus className="size-5" />}
              onClick={() => {
                show(null);
              }}
            >
              {tStaff('codesPage.add.button')}
            </Button>
          </div>
        )}
      </div>

      {notice === null ? null : (
        <div ref={noticeRef} tabIndex={-1} className="focus-visible:outline-none">
          <Banner
            tone={
              notice.kind === 'failed'
                ? 'danger'
                : notice.kind === 'added' && notice.count === 0
                  ? 'info'
                  : 'success'
            }
            title={noticeText(notice)}
            onDismiss={() => {
              setNotice(null);
            }}
          />
        </div>
      )}

      {printed.length === 0 ? (
        <FirstTables
          card={card}
          logo={logo}
          busy={adding}
          onAdd={add}
          onCounter={() => void addCounter()}
        />
      ) : (
        <>
          <div className="grid items-start gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8">
            <section
              aria-labelledby="codes-print"
              className="flex items-start gap-5 sm:gap-6 lg:sticky lg:top-8 lg:flex-col lg:items-stretch lg:gap-4"
            >
              <TableCard
                content={cardContent(card, printed[0] ?? null)}
                logo={logo}
                className="w-32 shrink-0 sm:w-44 lg:w-full"
              />
              <div className="flex min-w-0 flex-col items-start gap-3">
                <div className="flex flex-col gap-1">
                  <h2 id="codes-print" className="font-heading text-h3 text-ink">
                    {tStaff('codesPage.print.title')}
                  </h2>
                  <p className="text-small text-pretty text-muted">
                    {tStaff('codesPage.print.body')}
                  </p>
                  {opening.status === 'draft' ? (
                    <p className="text-small text-pretty text-ink">
                      {tStaff('codesPage.notOpen')}{' '}
                      <a href={hrefs.setup} className={textButtonVariants({ size: 'inline' })}>
                        {tStaff('dashboard.finishSetup')}
                      </a>
                    </p>
                  ) : null}
                </div>
                <Button asChild size="sm">
                  <a
                    href={file('print')}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => {
                      countPrint(printed.length);
                    }}
                  >
                    <Printer aria-hidden="true" className="size-5" />
                    {tStaffPlural('codesPage.print.all', printed.length)}
                    <span className="sr-only">({t('a11y.newTab')})</span>
                  </a>
                </Button>
              </div>
            </section>

            <div className="flex flex-col items-start gap-3">
              <CodesTable
                tables={tables}
                counter={counter}
                draft={opening.status === 'draft'}
                file={file}
                onPrint={() => {
                  countPrint(1);
                }}
                onEdit={show}
              />
              {counter === null ? (
                <TextButton size="touch" disabled={adding} onClick={() => void addCounter()}>
                  {tStaff('codesPage.list.addWhole')}
                </TextButton>
              ) : null}
            </div>
          </div>
        </>
      )}

      {opened === null ? null : opened.table === null ? (
        <AddTablesModal key={opened.turn} open={opened.open} onAdd={add} onClose={close} />
      ) : (
        <EditTableModal
          key={opened.turn}
          open={opened.open}
          table={opened.table}
          pictureHref={opened.table.code === null ? null : file('picture', opened.table.code)}
          onClose={close}
          onDone={(kind, table) => {
            setNotice({ kind, table });
            close();
          }}
        />
      )}
    </div>
  );
}

/** Before there is a code: how many tables there are, beside the card each one gets. */
function FirstTables({
  card,
  logo,
  busy,
  onAdd,
  onCounter,
}: {
  card: CardRestaurant;
  logo: string | null;
  busy: boolean;
  onAdd: (labels: readonly string[]) => Promise<OpeningProblem | null>;
  onCounter: () => void;
}) {
  const live = usePageLive();
  const [count, setCount] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const countRef = useRef<HTMLInputElement>(null);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || busy) return;
    const tables = countOf(count, MAX_TABLES);
    if (tables === null) {
      setProblem(tStaff('codesPage.errors.count', { max: MAX_TABLES }));
      countRef.current?.focus();
      return;
    }
    setSaving(true);
    const wrong = await onAdd(firstTables(tables));
    setSaving(false);
    if (wrong !== null) setProblem(tablesProblem(wrong));
  };

  return (
    <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-[minmax(0,26rem)_auto] md:justify-start md:gap-16">
      <div className="flex flex-col items-start gap-6">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-h2 text-balance text-ink">
            {tStaff('codesPage.start.title')}
          </h2>
          <p className="text-body text-pretty text-muted">{tStaff('codesPage.start.body')}</p>
        </div>
        <form
          noValidate
          onSubmit={(event) => void submit(event)}
          className="flex w-full flex-col items-start gap-4"
        >
          <SetupTextField
            ref={countRef}
            label={tStaff('codesPage.start.count')}
            value={count}
            inputMode="numeric"
            autoComplete="off"
            maxLength={3}
            error={problem ?? undefined}
            className="w-full max-w-48"
            inputClassName="tabular-nums"
            onValueChange={(value) => {
              setCount(value.replace(/\D/g, ''));
              setProblem(null);
            }}
          />
          <Button type="submit" loading={saving} disabled={!live || busy}>
            {tStaff('codesPage.start.make')}
          </Button>
        </form>
        <TextButton
          size="touch"
          className="text-left"
          disabled={!live || saving || busy}
          onClick={onCounter}
        >
          {tStaff('codesPage.start.counter')}
        </TextButton>
      </div>
      <TableCard
        content={cardContent(card, null)}
        logo={logo}
        className="w-52 max-w-full justify-self-center md:w-72"
      />
    </div>
  );
}

function CodesTable({
  tables,
  counter,
  draft,
  file,
  onPrint,
  onEdit,
}: {
  tables: RestaurantTable[];
  counter: RestaurantOpening['counter'];
  /** Nobody can have scanned one yet. */
  draft: boolean;
  file: (kind: 'print' | 'picture', code: string) => string;
  onPrint: () => void;
  onEdit: (table: RestaurantTable) => void;
}) {
  const whole = tStaff('codesPage.list.whole');
  const printLink = (code: string, table: string) => (
    <a
      href={file('print', code)}
      target="_blank"
      rel="noreferrer"
      aria-label={`${tStaff('codesPage.list.printNamed', { table })} (${t('a11y.newTab')})`}
      className={textButtonVariants({ size: 'touch' })}
      onClick={onPrint}
    >
      {tStaff('codesPage.list.print')}
    </a>
  );
  return (
    <div className="w-full rounded-card bg-surface ring-line">
      <table className="w-full text-left text-body">
        <caption className="sr-only">{tStaff('codesPage.list.label')}</caption>
        {/* On a phone each row says it all under the table's name. */}
        <thead className="hidden border-b border-line align-bottom text-small text-muted md:table-header-group">
          <tr>
            <th scope="col" className="w-full px-4 py-3 font-medium">
              {tStaff('codesPage.list.table')}
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              {tStaff('codesPage.list.code')}
            </th>
            {draft ? null : (
              <th scope="col" className="px-4 py-3 text-right font-medium">
                {tStaff('codesPage.list.scans')}
              </th>
            )}
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">{tStaff('codesPage.list.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {tables.map((table) => {
            const name = tableName(table.label);
            return (
              <CodeRow
                key={table.id}
                name={name}
                code={table.code}
                scans={draft ? null : table.scan_count}
                actions={
                  <>
                    {table.code === null ? null : printLink(table.code, name)}
                    <TextButton
                      size="touch"
                      aria-label={tStaff('codesPage.list.editNamed', { table: name })}
                      onClick={() => {
                        onEdit(table);
                      }}
                    >
                      {tStaff('codesPage.list.edit')}
                    </TextButton>
                  </>
                }
              />
            );
          })}
          {counter === null ? null : (
            <CodeRow
              name={whole}
              hint={
                <>
                  {tStaff('codesPage.list.wholeHint')}{' '}
                  <a
                    href={file('picture', counter.code)}
                    download
                    aria-label={tStaff('codesPage.list.pictureNamed', { table: whole })}
                    className={textButtonVariants({ size: 'inline' })}
                  >
                    {tStaff('codesPage.list.picture')}
                  </a>
                </>
              }
              code={counter.code}
              scans={draft ? null : counter.scan_count}
              actions={printLink(counter.code, whole)}
            />
          )}
        </tbody>
      </table>
    </div>
  );
}

function CodeRow({
  name,
  hint,
  code,
  scans,
  actions,
}: {
  name: string;
  hint?: ReactNode;
  code: string | null;
  scans: number | null;
  actions: ReactNode;
}) {
  return (
    <tr>
      <th scope="row" className="px-4 py-2 font-normal">
        <span className="flex flex-col">
          <span className="font-semibold wrap-anywhere text-ink">{name}</span>
          {hint === undefined ? null : <span className="text-small text-muted">{hint}</span>}
          {scans === null ? null : (
            <span className="text-small text-muted tabular-nums md:hidden">
              {tStaffPlural('codesPage.list.scanned', scans)}
            </span>
          )}
        </span>
      </th>
      <td className="hidden px-4 py-2 font-mono text-small text-muted md:table-cell">{code}</td>
      {scans === null ? null : (
        <td className="hidden px-4 py-2 text-right text-ink tabular-nums md:table-cell">{scans}</td>
      )}
      <td className="py-1 pr-4 md:pl-4">
        <div className="flex items-center justify-end gap-4 whitespace-nowrap">{actions}</div>
      </td>
    </tr>
  );
}
