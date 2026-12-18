'use client';

import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import type { ManagedRestaurant, StaffMember, StaffPage } from '@tekmadev/abar-shared/schemas';
import { Plus, UsersRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { ActivityRow } from '@/components/redeem/activity-row';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Tag } from '@/components/ui/tag';
import { TextButton } from '@/components/ui/text-button';
import { track } from '@/lib/analytics/client';
import { activityDays, activityLine, dayOrTime } from '@/lib/dashboard/labels';
import { activityOutcome, clockTime } from '@/lib/redeem/labels';

import { RemoveStaffModal, StaffPinModal, type StaffPinTask } from './staff-modals';

/** How much of the 30 days shows before "Show all". */
const FIRST_ACTIVITY = 10;

/** What just changed. A PIN is shown this once: nobody, Abar included, can read it later. */
type Notice =
  { kind: 'added' | 'pinSaved'; name: string; pin: string } | { kind: 'removed'; name: string };

type Dialog = StaffPinTask | { kind: 'remove'; person: StaffMember };

export interface StaffPageViewProps {
  restaurant: ManagedRestaurant;
  page: StaffPage;
  /** Staff redeem on this host, or on orders.abar.food. */
  redeemHref: string;
}

/**
 * C6: who may redeem rewards, each with their own PIN, and what was redeemed. `page` is what the
 * server read; every change reads it again (`lib/dashboard/actions.ts`).
 */
export function StaffPageView({ restaurant, page, redeemHref }: StaffPageViewProps) {
  // `turn` makes each opening a fresh form; a closing one keeps its words while it fades.
  const [dialog, setDialog] = useState<{ task: Dialog; open: boolean; turn: number } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  const open = (task: Dialog) => {
    setNotice(null);
    setDialog((last) => ({ task, open: true, turn: (last?.turn ?? 0) + 1 }));
  };
  const close = () => {
    setDialog((last) => (last === null ? null : { ...last, open: false }));
  };
  useEffect(() => {
    // The row that had the focus is gone.
    if (notice?.kind === 'removed') noticeRef.current?.focus();
  }, [notice]);

  const now = new Date(page.server_time);
  const active = page.staff.filter((person) => person.active);
  const former = page.staff.filter((person) => !person.active);
  const add = (
    <Button
      size="sm"
      leadingIcon={<Plus className="size-5" />}
      onClick={() => {
        open({ kind: 'add' });
      }}
    >
      {tStaff('staffPage.add')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex max-w-xl flex-col gap-1">
          <h1 className="font-heading text-h1 text-ink">{tStaff('staffPage.title')}</h1>
          <p className="text-body text-pretty text-muted">{tStaff('staffPage.body')}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button asChild size="sm" variant="secondary">
            <a href={redeemHref}>{tStaff('staffPage.openRedeem')}</a>
          </Button>
          {active.length === 0 ? null : add}
        </div>
      </div>

      {notice === null ? null : (
        <div ref={noticeRef} tabIndex={-1} className="focus-visible:outline-none">
          <Banner
            tone="success"
            title={
              notice.kind === 'removed'
                ? tStaff('staffPage.removed', { name: notice.name })
                : tStaff(`staffPage.${notice.kind}`, { name: notice.name, pin: notice.pin })
            }
            onDismiss={() => {
              setNotice(null);
            }}
          >
            {notice.kind === 'removed' ? null : tStaff('staffPage.tellThem')}
          </Banner>
        </div>
      )}

      {/* On a phone people who left come last; on a wide screen, under the people who are here. */}
      <div className="grid items-start gap-8 xl:grid-cols-5 xl:grid-rows-[auto_1fr] xl:gap-x-6">
        <div className="xl:col-span-3">
          {active.length === 0 ? (
            <EmptyState
              icon={<UsersRound />}
              title={tStaff('staffPage.empty.title')}
              body={tStaff('staffPage.empty.body')}
              action={add}
              className="rounded-card bg-surface ring-line"
            />
          ) : (
            <StaffTable
              people={active}
              now={now}
              timeZone={page.timezone}
              onNewPin={(person) => {
                open({ kind: 'pin', person });
              }}
              onRemove={(person) => {
                open({ kind: 'remove', person });
              }}
            />
          )}
        </div>
        <Activity
          page={page}
          now={now}
          className="xl:col-span-2 xl:col-start-4 xl:row-span-2 xl:row-start-1"
        />
        {former.length === 0 ? null : (
          <section aria-labelledby="staff-former" className="flex flex-col gap-3 xl:col-span-3">
            <div className="flex flex-col gap-1">
              <h2 id="staff-former" className="font-heading text-h3 text-ink">
                {tStaff('staffPage.former.title')}
              </h2>
              <p className="text-small text-muted">{tStaff('staffPage.former.body')}</p>
            </div>
            <ul className="flex flex-col divide-y divide-line rounded-card bg-surface px-4 ring-line">
              {former.map((person) => (
                <li key={person.id} className="flex items-center justify-between gap-3 py-1">
                  <span className="min-w-0 text-body wrap-anywhere text-ink">{person.name}</span>
                  <TextButton
                    size="touch"
                    className="shrink-0"
                    aria-label={tStaff('staffPage.former.bringBackNamed', { name: person.name })}
                    onClick={() => {
                      open({ kind: 'bringBack', person });
                    }}
                  >
                    {tStaff('staffPage.former.bringBack')}
                  </TextButton>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {dialog === null ? null : dialog.task.kind === 'remove' ? (
        <RemoveStaffModal
          key={dialog.turn}
          open={dialog.open}
          person={dialog.task.person}
          onClose={close}
          onDone={(staff) => {
            track('staff_removed', { restaurant: restaurant.slug });
            setNotice({ kind: 'removed', name: staff.name });
            close();
          }}
        />
      ) : (
        <StaffPinModal
          key={dialog.turn}
          open={dialog.open}
          task={dialog.task}
          restaurantId={restaurant.id}
          onClose={close}
          onDone={(staff, pin, kind) => {
            track(kind === 'add' ? 'staff_added' : 'staff_pin_set', {
              restaurant: restaurant.slug,
            });
            setNotice({ kind: kind === 'pin' ? 'pinSaved' : 'added', name: staff.name, pin });
            close();
          }}
        />
      )}
    </div>
  );
}

function StaffTable({
  people,
  now,
  timeZone,
  onNewPin,
  onRemove,
}: {
  people: StaffMember[];
  now: Date;
  timeZone: string;
  onNewPin: (person: StaffMember) => void;
  onRemove: (person: StaffMember) => void;
}) {
  return (
    <div className="rounded-card bg-surface ring-line">
      <table className="w-full text-left text-body">
        <caption className="sr-only">{tStaff('staffPage.list.label')}</caption>
        {/* On a phone each row says it all beside the name. */}
        <thead className="hidden border-b border-line align-bottom text-small text-muted md:table-header-group">
          <tr>
            <th scope="col" className="w-full px-4 py-3 font-medium">
              {tStaff('staffPage.list.name')}
            </th>
            <th scope="col" className="px-4 py-3 text-right font-medium">
              <span className="block w-24">{tStaff('staffPage.list.redeemed')}</span>
            </th>
            <th scope="col" className="px-4 py-3 font-medium whitespace-nowrap">
              {tStaff('staffPage.list.lastActive')}
            </th>
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">{tStaff('staffPage.list.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {people.map((person) => {
            const last =
              person.last_used_at === null ? null : dayOrTime(person.last_used_at, timeZone, now);
            return (
              <tr key={person.id}>
                <th scope="row" className="px-4 py-3 font-normal">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold wrap-anywhere text-ink">{person.name}</span>
                    {person.has_pin ? null : (
                      <Tag variant="pending">{tStaff('staffPage.list.noPin')}</Tag>
                    )}
                  </span>
                  <span className="flex flex-wrap gap-x-2 text-small text-muted *:whitespace-nowrap md:hidden">
                    <span>{tStaffPlural('staffPage.list.count', person.redeemed_30_days)}</span>
                    {last === null ? null : <span>{last}</span>}
                  </span>
                </th>
                <td className="hidden px-4 py-3 text-right text-ink tabular-nums md:table-cell">
                  {person.redeemed_30_days}
                </td>
                <td className="hidden px-4 py-3 whitespace-nowrap text-muted tabular-nums md:table-cell">
                  {last ?? tStaff('staffPage.list.never')}
                </td>
                <td className="py-1 pr-4">
                  <div className="flex items-center justify-end gap-4 whitespace-nowrap">
                    <TextButton
                      size="touch"
                      aria-label={tStaff('staffPage.list.newPinFor', { name: person.name })}
                      onClick={() => {
                        onNewPin(person);
                      }}
                    >
                      {tStaff('staffPage.list.newPin')}
                    </TextButton>
                    <TextButton
                      size="touch"
                      aria-label={tStaff('staffPage.list.removeNamed', { name: person.name })}
                      onClick={() => {
                        onRemove(person);
                      }}
                    >
                      {tStaff('staffPage.list.remove')}
                    </TextButton>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Activity({ page, now, className }: { page: StaffPage; now: Date; className?: string }) {
  const [all, setAll] = useState(false);
  const items = all ? page.activity : page.activity.slice(0, FIRST_ACTIVITY);
  return (
    <section aria-labelledby="staff-activity" className={className}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 id="staff-activity" className="font-heading text-h3 text-ink">
            {tStaff('staffPage.activity.title')}
          </h2>
          <p className="text-small text-muted">{tStaff('staffPage.activity.body')}</p>
        </div>
        {page.activity.length === 0 ? (
          <p className="text-body text-muted">{tStaff('staffPage.activity.empty')}</p>
        ) : (
          activityDays(items, page.timezone, now).map((day) => (
            <div key={day.date} className="flex flex-col gap-1.5">
              <h3 className="text-small font-semibold text-muted">{day.label}</h3>
              <ul className="flex flex-col divide-y divide-line rounded-card bg-surface px-4 ring-line">
                {day.items.map((item) => (
                  <ActivityRow
                    key={item.id}
                    outcome={activityOutcome(item)}
                    {...activityLine(item)}
                    at={item.at}
                    when={clockTime(item.at, page.timezone)}
                  />
                ))}
              </ul>
            </div>
          ))
        )}
        {items.length < page.activity.length ? (
          <TextButton
            size="touch"
            className="self-start"
            onClick={() => {
              setAll(true);
            }}
          >
            {tStaff('staffPage.activity.showAll', { count: page.activity.length })}
          </TextButton>
        ) : null}
      </div>
    </section>
  );
}
