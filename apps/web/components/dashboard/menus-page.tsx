'use client';

import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import type { ManagedMenu, ManagedRestaurant } from '@tekmadev/abar-shared/schemas';
import { FileUp, Plus, UtensilsCrossed } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Tag } from '@/components/ui/tag';
import { TextButton, textButtonVariants } from '@/components/ui/text-button';
import { track } from '@/lib/analytics/client';
import { cn } from '@/lib/cn';
import type { RecentImport } from '@/lib/dashboard/import-flow';
import {
  createMenuAction,
  deleteDraftAction,
  editMenuAction,
  takeDownMenuAction,
} from '@/lib/dashboard/menu-actions';
import { menuAnswer } from '@/lib/dashboard/menu-flow';

import { ConfirmModal, type Question } from './confirm-modal';
import type { MenuLinks } from './dashboard-area';
import { MenuNameModal } from './menu-name-modal';
import { openMenuProblemText, shortDate } from './menu-words';

interface Notice {
  tone: 'success' | 'danger';
  text: string;
  /** With the way on to the rest of the setup. */
  next?: boolean;
}
const DONE = {
  discard: 'menuPage.done.discarded',
  remove: 'menuPage.done.removed',
  takeDown: 'menuPage.done.takenDown',
} as const;

export interface MenusPageProps {
  restaurant: ManagedRestaurant;
  menus: ManagedMenu[];
  timeZone: string;
  links: MenuLinks;
  /** The menu that was just published, by its id: the page opens with the good news. */
  published: string | null;
  /** Menus can be read from files here. */
  canImport: boolean;
  /** A menu that is being read, or could not be, in the past day. */
  lastImport: RecentImport | null;
  /** The setup pages, which go on after a first menu of a restaurant that is not open yet. */
  setup: string;
}

/** C2: the restaurant's menus, most often one. Each is edited on a page of its own. */
export function MenusPage({
  restaurant,
  menus,
  timeZone,
  links,
  published,
  canImport,
  lastImport,
  setup,
}: MenusPageProps) {
  const importHref = `${links.list}/import${links.query}`;
  const router = useRouter();
  const news = menus.find((menu) => menu.live_menu_id !== null && menu.live_menu_id === published);
  // Next.js keeps this page while the owner edits a menu, so the news is worked out each time: a
  // first state would be from before anything was published.
  const newsId = news === undefined ? null : `${String(news.live_menu_id)}:${String(news.version)}`;
  const [readNews, setReadNews] = useState<string | null>(null);
  const [said, setSaid] = useState<Notice | null>(null);
  const setNotice = (next: Notice | null) => {
    setSaid(next);
    setReadNews(newsId);
  };
  const notice: Notice | null =
    said ??
    (news === undefined || newsId === readNews
      ? null
      : {
          tone: 'success',
          next: restaurant.status === 'draft',
          text: tStaff(
            restaurant.status === 'draft'
              ? 'menuPage.done.publishedDraft'
              : 'menuPage.done.published',
            { menu: news.name },
          ),
        });
  /** The menu being opened, so only its own button waits. */
  const [opening, setOpening] = useState<string | null>(null);
  const [leaving, startLeaving] = useTransition();
  const [naming, setNaming] = useState({ open: false, turn: 0 });
  const [question, setQuestion] = useState<Question | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // One id for the menu being made, however often the owner tries.
  const [newMenuId, setNewMenuId] = useState(() => crypto.randomUUID());

  const goTo = (menuId: string) => {
    startLeaving(() => {
      router.push(`${links.list}/${menuId}${links.query}`);
      // With the page, not before it: until then a second tap is for the same new menu.
      setNaming((last) => ({ ...last, open: false }));
      setNewMenuId(crypto.randomUUID());
    });
  };

  /** Makes a menu and opens it. Says what went wrong, or null when nothing did. */
  const create = async (name: string): Promise<string | null> => {
    setNotice(null);
    const result = await menuAnswer(createMenuAction(restaurant.id, newMenuId, name));
    if (!result.ok) return openMenuProblemText(result.error);
    track('menu_draft_opened', { restaurant: restaurant.slug, kind: 'new' });
    goTo(result.menu_id);
    return null;
  };

  const start = async () => {
    setOpening('new');
    const problem = await create(tStaff('menuPage.empty.name'));
    setOpening(null);
    if (problem !== null) setNotice({ tone: 'danger', text: problem });
  };

  const edit = async (menu: ManagedMenu) => {
    setNotice(null);
    if (menu.draft_menu_id !== null) {
      goTo(menu.draft_menu_id);
      return;
    }
    setOpening(menu.live_menu_id);
    const result = await menuAnswer(editMenuAction(menu.live_menu_id));
    setOpening(null);
    if (!result.ok) {
      setNotice({ tone: 'danger', text: openMenuProblemText(result.error) });
      return;
    }
    track('menu_draft_opened', { restaurant: restaurant.slug, kind: 'live' });
    goTo(result.menu_id);
  };

  const ask = (menu: ManagedMenu, what: keyof typeof DONE) => {
    const names = { menu: menu.name };
    const confirm = async () => {
      setBusy(true);
      const result =
        what === 'takeDown'
          ? await menuAnswer(takeDownMenuAction(menu.live_menu_id))
          : await menuAnswer(deleteDraftAction(menu.draft_menu_id));
      setBusy(false);
      setAsking(false);
      if (result.ok && what === 'takeDown') {
        track('menu_taken_down', { restaurant: restaurant.slug });
      }
      setNotice(
        result.ok
          ? { tone: 'success', text: tStaff(DONE[what], names) }
          : { tone: 'danger', text: openMenuProblemText(result.error) },
      );
    };
    setNotice(null);
    setQuestion({
      ...(what === 'discard'
        ? {
            title: tStaff('menuPage.confirm.discardTitle', names),
            body: tStaff('menuPage.confirm.discardBody'),
            confirm: tStaff('menuPage.confirm.discard'),
          }
        : what === 'remove'
          ? {
              title: tStaff('menuPage.confirm.removeTitle', names),
              body: tStaff('menuPage.confirm.removeBody'),
              confirm: tStaff('menuPage.confirm.delete'),
            }
          : {
              title: tStaff('menuPage.confirm.takeDownTitle', names),
              body: tStaff('menuPage.confirm.takeDownBody'),
              confirm: tStaff('menuPage.confirm.takeDown'),
            }),
      onConfirm: () => void confirm(),
    });
    setAsking(true);
  };

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex max-w-xl flex-col gap-1">
          <h1 className="font-heading text-h1 text-ink">{tStaff('menuPage.title')}</h1>
          <p className="text-body text-pretty text-muted">{tStaff('menuPage.body')}</p>
        </div>
        {menus.length === 0 ? null : (
          <div className="flex flex-wrap gap-2 md:shrink-0 md:justify-end">
            {canImport ? (
              <Button asChild variant="secondary" size="sm">
                <a href={importHref}>
                  <FileUp aria-hidden="true" className="size-5" />
                  {tStaff('menuPage.imports.add')}
                </a>
              </Button>
            ) : null}
            <Button
              variant="secondary"
              size="sm"
              leadingIcon={<Plus className="size-5" />}
              onClick={() => {
                setNaming((last) => ({ open: true, turn: last.turn + 1 }));
              }}
            >
              {tStaff('menuPage.add')}
            </Button>
          </div>
        )}
      </div>

      {notice === null ? null : (
        <Banner
          tone={notice.tone}
          title={notice.text}
          action={
            notice.next === true ? (
              <a href={setup} className={textButtonVariants({ size: 'touch' })}>
                {tStaff('dashboard.finishSetup')}
              </a>
            ) : undefined
          }
          onDismiss={() => {
            setNotice(null);
          }}
        />
      )}

      {lastImport === null ? null : <ImportLine last={lastImport} links={links} />}

      {menus.length === 0 ? (
        <EmptyState
          icon={<UtensilsCrossed />}
          title={tStaff('menuPage.empty.title')}
          body={tStaff(canImport ? 'menuPage.empty.importBody' : 'menuPage.empty.body')}
          action={
            <div className="flex flex-col items-center gap-2">
              {canImport ? (
                <Button asChild>
                  <a href={importHref}>
                    <FileUp aria-hidden="true" className="size-5" />
                    {tStaff('menuPage.imports.action')}
                  </a>
                </Button>
              ) : null}
              <Button
                variant={canImport ? 'tertiary' : 'primary'}
                loading={opening === 'new' || leaving}
                onClick={() => void start()}
              >
                {tStaff(canImport ? 'menuPage.empty.byHand' : 'menuPage.empty.action')}
              </Button>
            </div>
          }
          className="rounded-card bg-surface ring-line"
        />
      ) : (
        <ul
          aria-label={tStaff('menuPage.list.label')}
          className="flex flex-col divide-y divide-line rounded-card bg-surface ring-line"
        >
          {menus.map((menu) => (
            <MenuLine
              key={menu.draft_menu_id ?? menu.live_menu_id}
              menu={menu}
              timeZone={timeZone}
              guestHref={
                menu.live_menu_id === null
                  ? null
                  : `${links.list}/${menu.live_menu_id}/preview${links.query}`
              }
              opening={opening !== null && opening === menu.live_menu_id}
              disabled={opening !== null || leaving}
              onEdit={() => void edit(menu)}
              onAsk={(what) => {
                ask(menu, what);
              }}
            />
          ))}
        </ul>
      )}

      <MenuNameModal
        key={naming.turn}
        open={naming.open}
        name={null}
        leaving={leaving}
        onSave={create}
        onClose={() => {
          setNaming((last) => ({ ...last, open: false }));
        }}
      />
      <ConfirmModal
        question={question}
        open={asking}
        busy={busy}
        onClose={() => {
          setAsking(false);
        }}
      />
    </div>
  );
}

/** A menu that is on its way from files: an owner who left that page finds it here. */
function ImportLine({ last, links }: { last: RecentImport; links: MenuLinks }) {
  const query = new URLSearchParams(links.query);
  query.set('import', last.id);
  const reading = last.status === 'reading';
  return (
    <Banner
      tone={reading ? 'info' : 'warning'}
      title={tStaff(reading ? 'menuPage.imports.reading' : 'menuPage.imports.failed')}
      action={
        <a
          href={`${links.list}/import?${query.toString()}`}
          className={textButtonVariants({ size: 'touch' })}
        >
          {tStaff(reading ? 'menuPage.imports.see' : 'menuPage.imports.why')}
        </a>
      }
    />
  );
}

function MenuLine({
  menu,
  timeZone,
  guestHref,
  opening,
  disabled,
  onEdit,
  onAsk,
}: {
  menu: ManagedMenu;
  timeZone: string;
  guestHref: string | null;
  opening: boolean;
  disabled: boolean;
  onEdit: () => void;
  onAsk: (what: keyof typeof DONE) => void;
}) {
  const names = { menu: menu.name };
  const live = menu.live_menu_id !== null;
  const changed = live && menu.draft_menu_id !== null;
  const facts = [
    tStaffPlural('menuPage.dishes', menu.items),
    menu.published_at === null
      ? tStaff('menuPage.list.neverPublished')
      : tStaff('menuPage.list.published', { date: shortDate(menu.published_at, timeZone) }),
  ];
  return (
    <li className="flex flex-col gap-3 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="font-heading text-h3 wrap-anywhere text-ink">{menu.name}</h2>
          <Tag variant={live ? 'success' : 'neutral'}>
            {tStaff(live ? 'menuPage.list.live' : 'menuPage.list.notLive')}
          </Tag>
        </div>
        <p className="text-small text-muted">{facts.join(' · ')}</p>
        {changed || menu.needs_review > 0 ? (
          <p className="text-small font-medium text-ink">
            {[
              ...(changed ? [tStaff('menuPage.list.changes')] : []),
              ...(menu.needs_review > 0
                ? [tStaffPlural('menuPage.list.toCheck', menu.needs_review)]
                : []),
            ].join(' · ')}
          </p>
        ) : null}
      </div>
      <div
        className={cn(
          'flex flex-wrap items-center gap-x-5 gap-y-1',
          // Four actions on a phone: two rows of two, not one left over.
          changed && 'max-sm:grid max-sm:grid-cols-2 max-sm:justify-items-start',
        )}
      >
        <Button
          size="sm"
          loading={opening}
          disabled={disabled}
          aria-label={tStaff('menuPage.list.editNamed', names)}
          className="lg:order-last"
          onClick={onEdit}
        >
          {tStaff('menuPage.list.edit')}
        </Button>
        {guestHref === null ? null : (
          <a
            href={guestHref}
            aria-label={tStaff('menuPage.list.viewNamed', names)}
            className={textButtonVariants({ size: 'touch' })}
          >
            {tStaff('menuPage.list.view')}
          </a>
        )}
        {changed ? (
          <TextButton
            size="touch"
            aria-label={tStaff('menuPage.list.discardNamed', names)}
            onClick={() => {
              onAsk('discard');
            }}
          >
            {tStaff('menuPage.list.discard')}
          </TextButton>
        ) : null}
        <TextButton
          size="touch"
          aria-label={tStaff(
            live ? 'menuPage.list.takeDownNamed' : 'menuPage.list.removeNamed',
            names,
          )}
          onClick={() => {
            onAsk(live ? 'takeDown' : 'remove');
          }}
        >
          {tStaff(live ? 'menuPage.list.takeDown' : 'menuPage.list.remove')}
        </TextButton>
      </div>
    </li>
  );
}
