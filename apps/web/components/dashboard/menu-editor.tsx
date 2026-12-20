'use client';

import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { dinerTags, priceLabel } from '@tekmadev/abar-shared/rules';
import type {
  DishAvailability,
  DraftChoice,
  DraftDish,
  DraftMenu,
  DraftSection,
  ManagedRestaurant,
  ServingWindow,
} from '@tekmadev/abar-shared/schemas';
import { ArrowLeft, ArrowUpDown, ListPlus, Plus } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useOptimistic, useRef, useState, useTransition } from 'react';

import { DishFactsLine, PhotoTile } from '@/components/diner/parts';
import { useNow } from '@/components/diner/use-clock';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { keepFocusInView } from '@/components/ui/keep-focus-in-view';
import { SearchInput } from '@/components/ui/search-input';
import { Tag } from '@/components/ui/tag';
import { TextButton, textButtonVariants } from '@/components/ui/text-button';
import { track } from '@/lib/analytics/client';
import { cn } from '@/lib/cn';
import {
  deleteChoiceAction,
  deleteDishAction,
  deleteSectionAction,
  markDishesReviewedAction,
  publishMenuAction,
  renameMenuAction,
  saveDishAction,
  setDishAvailabilityAction,
} from '@/lib/dashboard/menu-actions';
import {
  asGuestsSee,
  availabilityOf,
  checkDish,
  dishesOf,
  dishProblem,
  isChanged,
  matchesSearch,
  menuAnswer,
  type MenuProblem,
  saysNothingOfAllergens,
  type TypedDish,
  typedDish,
  withAgreed,
} from '@/lib/dashboard/menu-flow';
import { moneyCents } from '@/lib/money';
import { dishFacts, mediaUrl, priceText } from '@/lib/restaurants/labels';

import { ConfirmModal, type Question } from './confirm-modal';
import type { MenuLinks } from './dashboard-area';
import { DishEditor } from './menu-dish-editor';
import { ImportNotes } from './menu-import-progress';
import { MenuNameModal } from './menu-name-modal';
import { MenuOrderView } from './menu-order';
import { PublishModal } from './menu-publish-modal';
import { type Agreed, ReviewList } from './menu-review';
import { SectionFormModal } from './menu-section-form';
import { menuProblemText, servedText, shortDate } from './menu-words';

interface Notice {
  tone: 'success' | 'danger';
  text: string;
}

export interface MenuEditorProps {
  restaurant: ManagedRestaurant;
  draft: DraftMenu;
  windows: readonly ServingWindow[];
  currency: string;
  timeZone: string;
  /** When guests last got a new version of this menu; null for one they never saw. */
  publishedAt: string | null;
  /** What the reader said about the files this menu came from, while there are dishes to check. */
  importNotes: readonly string[];
  /** When the server drew the page (ISO). */
  renderedAt: string;
  links: MenuLinks;
}

/**
 * C2: one menu, as its owner edits it. Everything here is a draft until "Publish", except what the
 * kitchen says right now (sold out today) and the times sections are served, which say so.
 *
 * A dish opens on a page of its own, by address (`?dish=`), so Back returns to the menu. What was
 * typed stays here meanwhile, and the dish's row says it is not saved yet.
 */
export function MenuEditor({
  restaurant,
  draft: saved,
  windows,
  currency,
  timeZone,
  publishedAt,
  importNotes,
  renderedAt,
  links,
}: MenuEditorProps) {
  const router = useRouter();
  const params = useSearchParams();
  const now = useNow(renderedAt);
  const rootRef = useRef<HTMLDivElement>(null);

  const [notice, setNotice] = useState<Notice | null>(null);
  const [query, setQuery] = useState('');
  // A menu that was just read from files opens with the dishes to check (`?show=check`).
  const [onlyToCheck, setOnlyToCheck] = useState(params.get('show') === 'check');
  // Dishes the owner agreed with leave the list at once, and come back if saving that fails.
  const [draft, showAgreed] = useOptimistic(saved, withAgreed);
  const [, startAgreeing] = useTransition();
  const [agreeing, setAgreeing] = useState<{
    problem: { dishId: string | null; text: string } | null;
    /** What happened, for screen readers: the list itself shows it. */
    said: string;
  }>({ problem: null, said: '' });
  const [ordering, setOrdering] = useState(false);
  const [unsaved, setUnsaved] = useState<Readonly<Record<string, TypedDish>>>({});
  const [saving, setSaving] = useState<'save' | 'another' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [acting, setActing] = useState<{ id: string; state: DishAvailability } | null>(null);
  const [sectionForm, setSectionForm] = useState<{
    open: boolean;
    turn: number;
    section: DraftSection | null;
  }>({ open: false, turn: 0, section: null });
  const [renaming, setRenaming] = useState({ open: false, turn: 0 });
  const [publishing, setPublishing] = useState({ open: false, turn: 0 });
  const [publishProblem, setPublishProblem] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, startLeaving] = useTransition();

  const dishes = dishesOf(draft);
  const toCheck = dishes.filter((dish) => dishProblem(dish) !== null);

  // ---- The dish that is open, by the page's address

  /** After "Save and add another": the next dish stands in until the address says so too. */
  const [following, setFollowing] = useState<{ saved: string; next: string } | null>(null);
  const address = params.get('dish');
  const dishId = following !== null && following.saved === address ? following.next : address;
  const openDish = dishes.find((dish) => dish.id === dishId) ?? null;
  const sectionOf = (id: string) =>
    draft.sections.find((section) => section.items.some((dish) => dish.id === id))?.id;
  const openSection =
    dishId === null
      ? undefined
      : (sectionOf(dishId) ??
        draft.sections.find((section) => section.id === params.get('section'))?.id);
  const open = dishId !== null && openSection !== undefined ? dishId : null;
  const original = openSection === undefined ? null : typedDish(openDish, openSection);

  /** How many times this page put a dish in the address, so leaving can go back to the menu. */
  const steps = useRef(0);
  /** The dish whose row gets the focus once the menu is drawn again. */
  const returnTo = useRef<string | null>(null);

  const addressOf = (dish: { id: string; sectionId: string } | null) => {
    const next = new URLSearchParams(window.location.search);
    next.delete('dish');
    next.delete('section');
    if (dish !== null) {
      next.set('dish', dish.id);
      next.set('section', dish.sectionId);
    }
    const search = next.toString();
    return `${window.location.pathname}${search === '' ? '' : `?${search}`}`;
  };
  const openDishPage = (id: string, sectionId: string) => {
    steps.current += 1;
    setProblem(null);
    setNotice(null);
    setFollowing(null);
    window.history.pushState(null, '', addressOf({ id, sectionId }));
  };
  const closeDishPage = (id: string) => {
    returnTo.current = id;
    setProblem(null);
    if (steps.current > 0) {
      steps.current -= 1;
      window.history.back();
    } else {
      window.history.replaceState(null, '', addressOf(null));
    }
  };

  // The focus follows the page: to the dish when it opens, back to its row when it closes.
  const shown = useRef(open);
  useEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    if (shown.current !== open) {
      if (open === null) returnTo.current ??= shown.current;
      else {
        window.scrollTo(0, 0);
        const name = root.querySelector<HTMLElement>('[data-field="name"]');
        const title = root.querySelector<HTMLElement>('[data-dish-title]');
        (openDish === null ? name : title)?.focus();
      }
      shown.current = open;
    }
    if (open !== null || returnTo.current === null) return;
    // A dish that was just added comes a moment after its page closes.
    const row = root.querySelector<HTMLElement>(`[data-dish="${returnTo.current}"]`);
    if (row === null) return;
    returnTo.current = null;
    row.focus();
  }, [open, openDish, draft]);

  /** The next dish to check, once the one the owner agreed with is off the list. */
  const reviewNext = useRef<string | null>(null);
  useEffect(() => {
    const next = reviewNext.current;
    if (next === null) return;
    reviewNext.current = null;
    rootRef.current
      ?.querySelector<HTMLElement>(
        next === 'none' ? '[data-all-checked]' : `[data-review="${next}"]`,
      )
      ?.focus();
  }, [draft]);

  const typing = Object.keys(unsaved).length > 0;
  useEffect(() => {
    if (!typing) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [typing]);

  const forget = (id: string) => {
    setUnsaved((last) => Object.fromEntries(Object.entries(last).filter(([each]) => each !== id)));
  };

  // ---- What the owner does

  const say = (text: string) => {
    setNotice({ tone: 'success', text });
  };
  const complain = (error: MenuProblem) => {
    setNotice({ tone: 'danger', text: menuProblemText(error) });
  };

  const saveDish = async (id: string, typed: TypedDish, then: 'save' | 'another') => {
    setSaving(then);
    setProblem(null);
    setNotice(null);
    const { dish } = checkDish(id, typed);
    const added = openDish === null;
    const photo = typed.photoPath === (openDish?.photo_path ?? null) ? undefined : typed.photoPath;
    const result = await menuAnswer(saveDishAction(draft.id, dish, photo));
    setSaving(null);
    if (!result.ok) {
      setProblem(menuProblemText(result.error));
      return;
    }
    track('menu_dish_saved', {
      restaurant: restaurant.slug,
      added,
      photo: typed.photoPath !== null,
    });
    // What was typed while it was being saved is still not saved.
    setUnsaved((last) =>
      last[id] === typed
        ? Object.fromEntries(Object.entries(last).filter(([each]) => each !== id))
        : last,
    );
    say(tStaff('menuPage.editor.saved', { name: dish.name }));
    if (then === 'save') closeDishPage(id);
    else {
      const next = crypto.randomUUID();
      setFollowing({ saved: id, next });
      window.history.replaceState(null, '', addressOf({ id: next, sectionId: typed.sectionId }));
    }
  };

  const agree = (agreed: readonly Agreed[]) => {
    const [first] = agreed;
    if (first === undefined) return;
    // The focus goes on to the next dish, since this one leaves the list.
    const rows = [...(rootRef.current?.querySelectorAll<HTMLElement>('[data-review]') ?? [])];
    const gone = new Set(agreed.map(({ dish }) => dish.id));
    const at = rows.findIndex((row) => row.dataset.review === first.dish.id);
    const left = rows.filter((row) => !gone.has(row.dataset.review ?? ''));
    const next = rows.slice(at + 1).find((row) => left.includes(row)) ?? left.at(-1);
    reviewNext.current = next?.dataset.review ?? 'none';
    setNotice(null);
    setAgreeing({ problem: null, said: '' });
    startAgreeing(async () => {
      showAgreed(
        Object.fromEntries(
          agreed.map(({ dish, price }) => [dish.id, price === null ? null : moneyCents(price)]),
        ),
      );
      const result =
        // A dish without a mark only lacked a price.
        first.price === null
          ? await menuAnswer(
              markDishesReviewedAction(
                draft.id,
                agreed.map(({ dish }) => dish.id),
              ),
            )
          : await menuAnswer(
              saveDishAction(
                draft.id,
                checkDish(first.dish.id, {
                  ...typedDish(first.dish, first.sectionId),
                  price: first.price,
                }).dish,
              ),
            );
      if (!result.ok) {
        setAgreeing({
          problem: {
            dishId: agreed.length > 1 ? null : first.dish.id,
            text: menuProblemText(result.error),
          },
          said: '',
        });
        return;
      }
      track('menu_dishes_checked', {
        restaurant: restaurant.slug,
        dishes: agreed.length,
        price: first.price !== null,
      });
      setAgreeing({
        problem: null,
        said: tStaffPlural('menuPage.editor.review.done', agreed.length),
      });
    });
  };

  const setAvailability = async (dish: DraftDish, state: DishAvailability) => {
    setActing({ id: dish.id, state });
    const result = await menuAnswer(setDishAvailabilityAction(dish.id, state));
    setActing(null);
    if (!result.ok) setProblem(menuProblemText(result.error));
  };

  const ask = (next: Omit<Question, 'onConfirm'>, onConfirm: () => Promise<void> | void) => {
    setQuestion({
      ...next,
      onConfirm: () => {
        const run = async () => {
          setBusy(true);
          await onConfirm();
          setBusy(false);
          setAsking(false);
        };
        void run();
      },
    });
    setAsking(true);
  };

  const leaveDish = (id: string) => {
    if (unsaved[id] === undefined) {
      closeDishPage(id);
      return;
    }
    ask(
      {
        title: tStaff('menuPage.confirm.leaveTitle'),
        body: tStaff('menuPage.confirm.leaveBody'),
        confirm: tStaff('menuPage.confirm.leave'),
        cancel: tStaff('menuPage.confirm.stay'),
      },
      () => {
        forget(id);
        closeDishPage(id);
      },
    );
  };

  const askDeleteDish = (dish: DraftDish) => {
    ask(
      {
        title: tStaff('menuPage.confirm.dishTitle', { dish: dish.name }),
        body: tStaff(
          dish.live_item_id === null ? 'menuPage.confirm.dishNewBody' : 'menuPage.confirm.dishBody',
        ),
        confirm: tStaff('menuPage.confirm.delete'),
      },
      async () => {
        const result = await menuAnswer(deleteDishAction(dish.id));
        if (!result.ok) {
          setProblem(menuProblemText(result.error));
          return;
        }
        forget(dish.id);
        closeDishPage(dish.id);
        returnTo.current = null;
        say(tStaff('menuPage.editor.deleted', { name: dish.name }));
      },
    );
  };

  const askDeleteSection = (section: DraftSection) => {
    const count = section.items.length;
    setSectionForm((last) => ({ ...last, open: false }));
    ask(
      {
        title: tStaff('menuPage.confirm.sectionTitle', { section: section.name }),
        body:
          count === 0
            ? tStaff('menuPage.confirm.sectionEmpty')
            : tStaffPlural('menuPage.confirm.sectionBody', count),
        confirm: tStaff('menuPage.confirm.delete'),
      },
      async () => {
        const result = await menuAnswer(deleteSectionAction(section.id));
        if (!result.ok) {
          complain(result.error);
          return;
        }
        for (const dish of section.items) forget(dish.id);
        say(tStaff('menuPage.editor.deleted', { name: section.name }));
      },
    );
  };

  const askDeleteChoice = (choice: DraftChoice, uses: number) => {
    ask(
      {
        title: tStaff('menuPage.confirm.choiceTitle', { choice: choice.name }),
        body:
          uses === 0
            ? tStaff('menuPage.confirm.choiceUnused')
            : tStaffPlural('menuPage.confirm.choiceBody', uses),
        confirm: tStaff('menuPage.confirm.delete'),
      },
      async () => {
        const result = await menuAnswer(deleteChoiceAction(draft.id, choice.id));
        if (!result.ok) {
          setProblem(menuProblemText(result.error));
          return;
        }
        // Dishes that are being typed lose it too, or saving them would ask for it again.
        setUnsaved((last) =>
          Object.fromEntries(
            Object.entries(last).map(([id, typed]) => [
              id,
              { ...typed, choiceIds: typed.choiceIds.filter((each) => each !== choice.id) },
            ]),
          ),
        );
      },
    );
  };

  const publish = async () => {
    setBusy(true);
    setPublishProblem(null);
    const result = await menuAnswer(publishMenuAction(draft.id, true));
    setBusy(false);
    if (result.ok) {
      track('menu_published', {
        restaurant: restaurant.slug,
        first: draft.live_menu_id === null,
        dishes: dishes.length,
      });
      const query = new URLSearchParams(links.query);
      query.set('published', result.menu_id);
      startLeaving(() => {
        router.push(`${links.list}?${query.toString()}`);
        // With the page: Next.js keeps this one for Back.
        setPublishing((last) => ({ ...last, open: false }));
      });
      return;
    }
    switch (result.error) {
      case 'name_taken':
      case 'no_draft':
      case 'signed_out':
      case 'unavailable':
        setPublishProblem(menuProblemText(result.error));
        return;
      default:
        // Nothing stopped it here, so the menu was changed on another screen meanwhile.
        setPublishProblem(tStaff('menuPage.errors.changed'));
        router.refresh();
    }
  };

  // ---- Drawing

  const questions = (
    <ConfirmModal
      question={question}
      open={asking}
      busy={busy}
      onClose={() => {
        setAsking(false);
      }}
    />
  );
  const banner =
    notice === null ? null : (
      <Banner
        tone={notice.tone}
        title={notice.text}
        onDismiss={() => {
          setNotice(null);
        }}
      />
    );

  if (open !== null && original !== null) {
    const typed = unsaved[open] ?? original;
    const live = openDish !== null && openDish.live_item_id !== null;
    return (
      <div ref={rootRef} className="flex flex-col gap-5">
        {banner}
        <DishEditor
          key={open}
          draft={draft}
          dish={openDish}
          dishId={open}
          typed={typed}
          onType={(next) => {
            if (isChanged(next, original)) setUnsaved((last) => ({ ...last, [open]: next }));
            else forget(open);
          }}
          currency={currency}
          availability={
            live ? (acting?.id === open ? acting.state : availabilityOf(openDish, now)) : null
          }
          onAvailability={(state) => {
            if (openDish !== null) void setAvailability(openDish, state);
          }}
          problem={problem}
          saving={saving}
          onSave={(then) => void saveDish(open, typed, then)}
          onLeave={() => {
            leaveDish(open);
          }}
          onDelete={() => {
            if (openDish !== null) askDeleteDish(openDish);
          }}
          onDeleteChoice={askDeleteChoice}
        />
        {questions}
      </div>
    );
  }

  if (ordering) {
    return (
      <div ref={rootRef}>
        <MenuOrderView
          draft={draft}
          onClose={() => {
            setOrdering(false);
          }}
          onDone={() => {
            setOrdering(false);
            say(tStaff('menuPage.editor.ordered'));
          }}
        />
      </div>
    );
  }

  const searching = query.trim() !== '' || onlyToCheck;
  const finds = (dish: DraftDish) =>
    (!onlyToCheck || dishProblem(dish) !== null) &&
    (query.trim() === '' || matchesSearch(dish, query.trim()));
  const sections = draft.sections
    .map((section) => ({ section, items: section.items.filter(finds) }))
    .filter(({ items }) => !searching || items.length > 0);
  const editSection = (section: DraftSection | null) => {
    setNotice(null);
    setSectionForm((last) => ({ open: true, turn: last.turn + 1, section }));
  };
  /** New dishes that were typed and not saved, kept at the end of their section. */
  const startedIn = (sectionId: string) =>
    Object.entries(unsaved).filter(
      ([id, typed]) => typed.sectionId === sectionId && sectionOf(id) === undefined,
    );

  return (
    <div ref={rootRef} className="flex max-w-5xl flex-col gap-5">
      <div className="flex flex-col items-start gap-1">
        <a
          href={`${links.list}${links.query}`}
          className={cn(
            textButtonVariants({ size: 'touch' }),
            'gap-1.5 no-underline hover:underline',
          )}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {tStaff('menuPage.editor.back')}
        </a>
        <div className="flex max-w-full flex-wrap items-baseline gap-x-4">
          <h1 className="font-heading text-h1 wrap-anywhere text-ink">{draft.name}</h1>
          <TextButton
            size="touch"
            onClick={() => {
              setRenaming((last) => ({ open: true, turn: last.turn + 1 }));
            }}
          >
            {tStaff('menuPage.editor.rename')}
          </TextButton>
        </div>
        <p className="text-body text-pretty text-muted">
          {publishedAt === null || draft.live_menu_id === null
            ? tStaff('menuPage.editor.neverPublished')
            : tStaff('menuPage.editor.stillLive', { date: shortDate(publishedAt, timeZone) })}
        </p>
      </div>

      {draft.sections.length === 0 ? null : (
        // On a phone only the buttons stay in view: with the search, it was a quarter of the screen.
        // With large text even those are too much.
        <div className="sticky top-0 z-10 -mx-screen flex flex-wrap items-center gap-2 border-b border-line bg-bg px-screen py-3 max-sm:-top-16 lg:-mx-9 lg:px-9 large-text:static">
          <SearchInput
            label={tStaff('menuPage.editor.search')}
            value={query}
            onValueChange={setQuery}
            className="max-sm:w-full sm:max-w-80 sm:flex-1"
          />
          <div className="flex flex-1 flex-wrap gap-2 max-sm:*:flex-1 sm:justify-end">
            <Button asChild variant="secondary">
              <a href={`${links.list}/${draft.id}/preview${links.query}`}>
                {tStaff('menuPage.editor.preview')}
              </a>
            </Button>
            <Button
              onClick={() => {
                setPublishProblem(null);
                setPublishing((last) => ({ open: true, turn: last.turn + 1 }));
              }}
            >
              {tStaff('menuPage.editor.publish')}
            </Button>
          </div>
        </div>
      )}

      {/* The margins keep what the keyboard reaches clear of the bar above (WCAG 2.4.11). */}
      <div ref={keepFocusInView} className="flex flex-col gap-5 **:scroll-mt-24">
        {banner}

        {toCheck.length === 0 && !onlyToCheck ? null : (
          <div
            role="group"
            aria-label={tStaff('menuPage.editor.filter.label')}
            className="flex flex-wrap gap-2"
          >
            <Chip
              selected={!onlyToCheck}
              onClick={() => {
                setOnlyToCheck(false);
              }}
            >
              {tStaff('menuPage.editor.filter.all')}
            </Chip>
            <Chip
              selected={onlyToCheck}
              onClick={() => {
                setOnlyToCheck(true);
              }}
            >
              {tStaff('menuPage.editor.filter.toCheck', { count: toCheck.length })}
            </Chip>
          </div>
        )}

        {toCheck.length === 0 ? null : (
          <ImportNotes title={tStaff('menuPage.editor.review.notes')} notes={importNotes} />
        )}
        <p role="status" className="sr-only">
          {agreeing.said}
        </p>

        {draft.sections.length === 0 ? (
          <EmptyState
            icon={<ListPlus />}
            title={tStaff('menuPage.editor.empty.title')}
            body={tStaff('menuPage.editor.empty.body')}
            action={
              <Button
                onClick={() => {
                  editSection(null);
                }}
              >
                {tStaff('menuPage.editor.addSection')}
              </Button>
            }
            className="rounded-card bg-surface ring-line"
          />
        ) : sections.length === 0 ? (
          <p
            role="status"
            tabIndex={-1}
            data-all-checked
            className="py-6 text-body text-muted focus-visible:outline-none"
          >
            {query.trim() === ''
              ? tStaff('menuPage.editor.nothingToCheck')
              : tStaff('menuPage.editor.noResults', { query: query.trim() })}
          </p>
        ) : onlyToCheck ? (
          <ReviewList
            draft={draft}
            sections={sections}
            currency={currency}
            problem={agreeing.problem}
            onAgree={agree}
            onOpen={openDishPage}
          />
        ) : (
          sections.map(({ section, items }) => (
            <SectionCard
              key={section.id}
              section={section}
              items={items}
              started={searching ? [] : startedIn(section.id)}
              served={windows.find((window) => window.id === section.availability_id)}
              unsaved={unsaved}
              currency={currency}
              now={now}
              onEdit={() => {
                editSection(section);
              }}
              onOpen={(id) => {
                openDishPage(id, section.id);
              }}
              onAdd={
                searching
                  ? undefined
                  : () => {
                      openDishPage(crypto.randomUUID(), section.id);
                    }
              }
            />
          ))
        )}

        {draft.sections.length === 0 || searching ? null : (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Button
              variant="secondary"
              leadingIcon={<Plus className="size-5" />}
              onClick={() => {
                editSection(null);
              }}
            >
              {tStaff('menuPage.editor.addSection')}
            </Button>
            {dishes.length + draft.sections.length < 2 ? null : (
              <TextButton
                size="touch"
                className="gap-1.5"
                onClick={() => {
                  setNotice(null);
                  setOrdering(true);
                }}
              >
                <ArrowUpDown aria-hidden="true" className="size-4" />
                {tStaff('menuPage.editor.order.change')}
              </TextButton>
            )}
          </div>
        )}
      </div>

      <SectionFormModal
        key={`section-${String(sectionForm.turn)}`}
        open={sectionForm.open}
        restaurantId={restaurant.id}
        menuId={draft.id}
        section={sectionForm.section}
        windows={windows}
        onClose={() => {
          setSectionForm((last) => ({ ...last, open: false }));
        }}
        onDone={(name) => {
          setSectionForm((last) => ({ ...last, open: false }));
          say(tStaff('menuPage.editor.saved', { name }));
        }}
        onDelete={() => {
          if (sectionForm.section !== null) askDeleteSection(sectionForm.section);
        }}
      />
      <MenuNameModal
        key={`name-${String(renaming.turn)}`}
        open={renaming.open}
        name={draft.name}
        onSave={async (name) => {
          const result = await menuAnswer(renameMenuAction(draft.id, name));
          if (!result.ok) return menuProblemText(result.error);
          setRenaming((last) => ({ ...last, open: false }));
          say(tStaff('menuPage.editor.renamed', { name: name.trim() }));
          return null;
        }}
        onClose={() => {
          setRenaming((last) => ({ ...last, open: false }));
        }}
      />
      <PublishModal
        key={`publish-${String(publishing.turn)}`}
        open={publishing.open}
        draft={draft}
        restaurantIsDraft={restaurant.status === 'draft'}
        busy={busy || leaving}
        problem={publishProblem}
        onClose={() => {
          setPublishing((last) => ({ ...last, open: false }));
        }}
        onOpenDish={(dish) => {
          setPublishing((last) => ({ ...last, open: false }));
          const section = sectionOf(dish.id);
          if (section !== undefined) openDishPage(dish.id, section);
        }}
        onPublish={() => void publish()}
      />
      {questions}
    </div>
  );
}

function SectionCard({
  section,
  items,
  started,
  served,
  unsaved,
  currency,
  now,
  onEdit,
  onOpen,
  onAdd,
}: {
  section: DraftSection;
  /** Its dishes that the search leaves. */
  items: readonly DraftDish[];
  /** New dishes typed and not saved, by id. */
  started: readonly (readonly [string, TypedDish])[];
  served: ServingWindow | undefined;
  unsaved: Readonly<Record<string, TypedDish>>;
  currency: string;
  now: Date;
  onEdit: () => void;
  onOpen: (dishId: string) => void;
  onAdd: (() => void) | undefined;
}) {
  return (
    <Card asChild padding="none">
      <section aria-labelledby={`section-${section.id}`}>
        <div className="flex items-start gap-4 px-4 pt-4 pb-3 sm:px-5">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2
              id={`section-${section.id}`}
              className="font-heading text-h2 wrap-anywhere text-ink"
            >
              {section.name}
            </h2>
            {section.description === null ? null : (
              <p className="text-small text-pretty text-muted">{section.description}</p>
            )}
            {served === undefined ? null : (
              <p className="text-small text-muted">{servedText(served)}</p>
            )}
          </div>
          <TextButton
            size="touch"
            className="-my-2 shrink-0"
            aria-label={tStaff('menuPage.editor.editSectionNamed', { section: section.name })}
            onClick={onEdit}
          >
            {tStaff('menuPage.editor.editSection')}
          </TextButton>
        </div>
        {items.length + started.length === 0 ? (
          <p className="border-t border-line px-4 py-4 text-body text-muted sm:px-5">
            {tStaff('menuPage.editor.noDishes')}
          </p>
        ) : (
          <ul className="flex flex-col">
            {items.map((dish) => (
              <li key={dish.id} className="border-t border-line">
                <DishRow
                  dish={dish}
                  unsaved={unsaved[dish.id] !== undefined}
                  currency={currency}
                  now={now}
                  onOpen={() => {
                    onOpen(dish.id);
                  }}
                />
              </li>
            ))}
            {started.map(([id, typed]) => (
              <li key={id} className="border-t border-line">
                <button
                  type="button"
                  data-dish={id}
                  onClick={() => {
                    onOpen(id);
                  }}
                  className={rowClasses}
                >
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-body font-semibold wrap-anywhere text-ink">
                      {typed.name.trim() === '' ? tStaff('menuPage.editor.newDish') : typed.name}
                    </span>{' '}
                    <Tag variant="pending">{tStaff('menuPage.editor.status.unsaved')}</Tag>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {onAdd === undefined ? null : (
          <div className="border-t border-line px-4 py-1 sm:px-5">
            <TextButton
              size="touch"
              className="gap-1.5 no-underline hover:underline"
              aria-label={tStaff('menuPage.editor.addDishTo', { section: section.name })}
              onClick={onAdd}
            >
              <Plus aria-hidden="true" className="size-4" />
              {tStaff('menuPage.editor.addDish')}
            </TextButton>
          </div>
        )}
      </section>
    </Card>
  );
}

const rowClasses =
  'flex w-full items-start gap-4 px-4 py-3.5 text-left transition-colors duration-(--abar-duration-fast) ease-move hover:bg-sunken focus-visible:focus-ring sm:px-5';

/** A dish as guests read it, with what only its owner sees: what is missing, and what is not saved. */
function DishRow({
  dish,
  unsaved,
  currency,
  now,
  onOpen,
}: {
  dish: DraftDish;
  unsaved: boolean;
  currency: string;
  now: Date;
  onOpen: () => void;
}) {
  const item = asGuestsSee(dish);
  const photo = mediaUrl(dish.photo_path, 'card');
  const problem = dishProblem(dish);
  const state = dish.live_item_id === null ? 'available' : availabilityOf(dish, now);
  const tags = [
    unsaved ? <Tag variant="pending">{tStaff('menuPage.editor.status.unsaved')}</Tag> : null,
    problem === 'noPrice' ? (
      <Tag variant="danger">{tStaff('menuPage.editor.status.noPrice')}</Tag>
    ) : null,
    dish.needs_review ? <Tag variant="ask">{tStaff('menuPage.editor.status.review')}</Tag> : null,
    state === 'sold_out_today' ? <Tag>{tStaff('menuPage.editor.status.soldOut')}</Tag> : null,
    state === 'unavailable' ? <Tag>{tStaff('menuPage.editor.status.off')}</Tag> : null,
  ].filter((tag) => tag !== null);
  return (
    <button type="button" data-dish={dish.id} onClick={onOpen} className={rowClasses}>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {/* The spaces between the parts are not drawn (flex), but keep the words apart. */}
        <span className="text-body font-semibold wrap-anywhere text-ink">{dish.name}</span>{' '}
        {dish.description === null ? null : (
          <span className="line-clamp-1 text-small text-muted">{dish.description}</span>
        )}{' '}
        <DishFactsLine
          price={priceText(priceLabel(item), currency)}
          facts={dishFacts(item, dinerTags(item))}
          state={null}
        />{' '}
        {saysNothingOfAllergens(dish) ? (
          <span className="text-caption text-muted">{tStaff('menuPage.editor.noAllergens')}</span>
        ) : null}
        {tags.length === 0 ? null : (
          <span className="flex flex-wrap gap-2 pt-1">
            {tags.map((tag, index) => (
              <span key={index} className="contents">
                {tag}{' '}
              </span>
            ))}
          </span>
        )}
      </span>
      {photo === null ? null : <PhotoTile src={photo} className="size-16" />}
    </button>
  );
}
