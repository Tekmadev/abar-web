'use client';

import {
  type ChatAnswer,
  chatAnswerText,
  chatClosingText,
  chatDishGroups,
  chatErrorText,
  chatNeedLabel,
  type ChatVerdict,
} from '@tekmadev/abar-shared/chat';
import { CHAT_MAX_QUESTION_LENGTH, type TagCode } from '@tekmadev/abar-shared/constants';
import { t } from '@tekmadev/abar-shared/copy';
import { buildMenuModel, type ItemView } from '@tekmadev/abar-shared/rules';
import type { PublishedMenu } from '@tekmadev/abar-shared/schemas';
import { ArrowLeft, ArrowUp, CircleCheck, CircleX, Info } from 'lucide-react';
import { type ReactNode, type SubmitEvent, useEffect, useMemo, useRef, useState } from 'react';

import { Button, IconButton } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { controlClasses, Field } from '@/components/ui/field';
import { Sheet } from '@/components/ui/sheet';
import { Spinner } from '@/components/ui/spinner';
import { Tag } from '@/components/ui/tag';
import { TextButton } from '@/components/ui/text-button';
import { track } from '@/lib/analytics/client';
import { type ChatTurn, useMenuChat } from '@/lib/chat/use-menu-chat';
import { cn } from '@/lib/cn';

import { AllergenNotice } from './parts';

const SUGGESTIONS = ['popular', 'vegetarian', 'notSpicy', 'noNuts'] as const;

export interface ChatSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restaurantSlug: string;
  menu: PublishedMenu;
  now: Date;
  /**
   * One dish as a menu row, the same as on the menu, so it behaves the same. `canAdd`: with its
   * "+"; a dish that does not fit, or has to be asked about, opens but has none.
   */
  renderDish: (view: ItemView, look: { divider: boolean; canAdd: boolean }) => ReactNode;
}

/**
 * A4, B7: questions about the menu. An answer is made of the menu's own rows, not of prose: what
 * the assistant says introduces them, and for diets and allergens it says nothing. Those answers
 * are the restaurant's own tags, in words from the shared copy, with who to confirm them with.
 */
export function ChatSheet({
  open,
  onOpenChange,
  restaurantSlug,
  menu,
  now,
  renderDish,
}: ChatSheetProps) {
  const chat = useMenuChat(restaurantSlug);
  const [showing, setShowing] = useState<ChatTurn | null>(null);
  const [draft, setDraft] = useState('');
  const start = useRef<HTMLParagraphElement>(null);
  const views = useMemo(() => dishViews(menu, now), [menu, now]);
  const { turns, waiting, full, preferences } = chat;
  const last = turns.at(-1);

  // A new question goes to the top, with its answer under it: long answers are read from their
  // beginning, not from their end. Back from what a server was shown, it is that question again.
  const scrollTo = useRef<HTMLLIElement>(null);
  const [cameFrom, setCameFrom] = useState<number | null>(null);
  const lastId = last?.id;
  const topId = cameFrom ?? lastId;
  useEffect(() => {
    if (topId !== undefined && showing === null)
      scrollTo.current?.scrollIntoView({ block: 'start' });
  }, [topId, showing]);

  const ask = (question: string, from: 'suggestion' | 'typed') => {
    setCameFrom(null);
    chat.ask(question, from);
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (waiting || draft.trim() === '') return;
    ask(draft, 'typed');
    setDraft('');
  };
  const show = (turn: ChatTurn) => {
    track('menu_chat_shown_to_staff', { restaurant: restaurantSlug });
    setCameFrom(turn.id);
    setShowing(turn);
  };

  if (showing !== null) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange} title={t('chat.forServer.title')} fill>
        <ForServer
          turn={showing}
          preferences={preferences}
          views={views}
          onBack={() => {
            setShowing(null);
          }}
        />
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('chat.title')}
      fill
      initialFocus={start}
      footer={
        full ? (
          <div className="flex flex-col gap-3">
            {/* A refused question already says it. */}
            {last?.error === 'session_full' ? null : (
              <p className="text-small text-pretty text-muted">{t('chat.full')}</p>
            )}
            <Button
              fullWidth
              onClick={() => {
                setCameFrom(null);
                chat.startNew();
              }}
            >
              {t('chat.startNew')}
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex items-center gap-2">
            <Field label={t('chat.title')} htmlFor="menu-chat" hideLabel className="flex-1">
              <input
                id="menu-chat"
                value={draft}
                onChange={(event) => {
                  setDraft(event.target.value);
                }}
                placeholder={t('chat.placeholder')}
                maxLength={CHAT_MAX_QUESTION_LENGTH}
                enterKeyHint="send"
                autoComplete="off"
                className={controlClasses}
              />
            </Field>
            <IconButton
              type="submit"
              variant="primary"
              label={t('chat.send')}
              icon={<ArrowUp />}
              disabled={waiting || draft.trim() === ''}
            />
          </form>
        )
      }
    >
      <div className="flex flex-col gap-6">
        {preferences.length === 0 ? null : (
          <p className="flex flex-wrap items-center gap-2 text-small text-muted">
            {t('chat.preferences')}
            {preferences.map((code) => (
              <Tag key={code}>{chatNeedLabel(code)}</Tag>
            ))}
          </p>
        )}
        {turns.length === 0 ? (
          <div className="flex flex-col gap-4">
            {/* Focus starts here, so a phone shows the suggestions and not its keyboard. */}
            <p ref={start} tabIndex={-1} className="text-body text-muted focus:outline-none">
              {t('chat.intro')}
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((key) => (
                <Chip
                  key={key}
                  onClick={() => {
                    ask(t(`chat.prompts.${key}`), 'suggestion');
                  }}
                >
                  {t(`chat.prompts.${key}`)}
                </Chip>
              ))}
            </div>
          </div>
        ) : (
          <ol className="flex flex-col gap-8">
            {turns.map((turn) => (
              <li
                key={turn.id}
                ref={turn.id === topId ? scrollTo : undefined}
                className={cn(
                  'flex scroll-mt-4 flex-col gap-4',
                  // Room under the last question, so it can be scrolled to the top.
                  turn.id === lastId && turns.length > 1 && 'min-h-[100cqh]',
                )}
              >
                <p className="max-w-[85%] self-end rounded-card bg-primary-soft px-4 py-2.5 text-body wrap-anywhere text-ink">
                  <span className="sr-only">{t('chat.you')}: </span>
                  {turn.question}
                </p>
                <Answer
                  turn={turn}
                  views={views}
                  renderDish={renderDish}
                  onShow={() => {
                    show(turn);
                  }}
                  onRetry={turn.id === lastId ? chat.retry : undefined}
                />
              </li>
            ))}
          </ol>
        )}
        {/* Said once the answer is whole: words as they come in would be read over each other. */}
        <p role="status" className="sr-only">
          {last === undefined ? '' : waiting ? t('chat.thinking') : spokenAnswer(last, views)}
        </p>
      </div>
    </Sheet>
  );
}

type Views = ReadonlyMap<string, ItemView>;

/** Every dish on the menu, whatever is typed in the menu's search. */
function dishViews(menu: PublishedMenu, now: Date): Views {
  const views = new Map<string, ItemView>();
  for (const row of buildMenuModel(menu, now, '').rows) {
    if (row.type === 'item') views.set(row.view.item.id, row.view);
  }
  return views;
}

/** An answer with the dishes this page can show: the menu may have changed since it loaded. */
function shownAnswer(answer: ChatAnswer, views: Views): ChatAnswer {
  return { ...answer, dishes: answer.dishes.filter((dish) => views.has(dish.id)) };
}

const namesOf = (dishes: ChatAnswer['dishes'], views: Views) =>
  dishes.flatMap(({ id }) => views.get(id)?.item.name ?? []);

/** An answer as one text, for screen readers. */
function spokenAnswer(turn: ChatTurn, views: Views): string {
  if (turn.error !== null) return chatErrorText(turn.error);
  if (turn.answer === null) return '';
  const answer = shownAnswer(turn.answer, views);
  return [
    chatAnswerText(answer),
    ...chatDishGroups(answer).map(({ title, dishes }) =>
      [title, namesOf(dishes, views).join(', ')].filter(Boolean).join(' '),
    ),
    chatClosingText(answer),
    answer.confirm ? t('safety.allergenDisclaimer') : null,
  ]
    .filter(Boolean)
    .join(' ');
}

const VERDICT_LOOK: Record<ChatVerdict, { icon: ReactNode; className: string }> = {
  fits: { icon: <CircleCheck />, className: 'text-success' },
  conflicts: { icon: <CircleX />, className: 'text-danger' },
  ask: { icon: <Info />, className: 'text-ink' },
};

function Answer({
  turn,
  views,
  renderDish,
  onShow,
  onRetry,
}: {
  turn: ChatTurn;
  views: Views;
  renderDish: ChatSheetProps['renderDish'];
  onShow: () => void;
  onRetry?: () => void;
}) {
  if (turn.error !== null) {
    return (
      <div className="flex flex-col items-start">
        <p className="text-body text-pretty text-ink">{chatErrorText(turn.error)}</p>
        <div className="flex flex-wrap gap-x-6">
          {onRetry !== undefined &&
          (turn.error === 'unavailable' || turn.error === 'signed_out') ? (
            <TextButton size="touch" onClick={onRetry}>
              {t('common.retry')}
            </TextButton>
          ) : null}
          <TextButton size="touch" onClick={onShow}>
            {t('chat.talkToStaff')}
          </TextButton>
        </div>
      </div>
    );
  }
  if (turn.answer === null) {
    return turn.words === '' ? (
      <p className="flex items-center gap-2 text-body text-muted">
        <Spinner />
        {t('chat.thinking')}
      </p>
    ) : (
      <p className="text-body text-pretty text-ink">{turn.words}</p>
    );
  }

  const answer = shownAnswer(turn.answer, views);
  const text = chatAnswerText(answer);
  const closing = chatClosingText(answer);
  const judged =
    answer.outcome === 'ask_server' || answer.dishes.some(({ verdict }) => verdict !== null);
  return (
    <div className="flex flex-col gap-4">
      {judged && answer.needs.length > 0 ? (
        <p className="text-small font-semibold text-ink">
          {t('chat.forNeeds', { needs: answer.needs.map(chatNeedLabel).join(', ').toLowerCase() })}
        </p>
      ) : null}
      {text === null ? null : <p className="text-body text-pretty text-ink">{text}</p>}
      {chatDishGroups(answer).map(({ verdict, title, dishes }) => (
        <section key={verdict ?? 'dishes'} className="flex flex-col">
          {title === null ? null : (
            <h3
              className={cn(
                'flex items-start gap-2 text-small font-semibold [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0',
                verdict === null ? 'text-ink' : VERDICT_LOOK[verdict].className,
              )}
            >
              {verdict === null ? null : (
                <span aria-hidden="true">{VERDICT_LOOK[verdict].icon}</span>
              )}
              {title}
            </h3>
          )}
          <ul className="flex flex-col">
            {dishes.map(({ id }, index) => {
              const view = views.get(id);
              return view === undefined
                ? null
                : renderDish(view, {
                    divider: index > 0,
                    canAdd: verdict === null || verdict === 'fits',
                  });
            })}
          </ul>
        </section>
      ))}
      {closing === null ? null : <p className="text-small text-muted">{closing}</p>}
      {answer.confirm ? (
        <AllergenNotice onConfirm={onShow} />
      ) : answer.outcome === 'answered' ? null : (
        <TextButton size="touch" className="self-start" onClick={onShow}>
          {t('chat.talkToStaff')}
        </TextButton>
      )}
    </div>
  );
}

/**
 * What a guest holds up for their server: their own words first, since the menu chat may have
 * missed something in them, then what it understood, large enough to read at arm's length.
 */
function ForServer({
  turn,
  preferences,
  views,
  onBack,
}: {
  turn: ChatTurn;
  preferences: readonly TagCode[];
  views: Views;
  onBack: () => void;
}) {
  const needs = turn.answer?.needs ?? preferences;
  const dishes = namesOf(turn.answer?.dishes ?? [], views);
  // From its beginning, wherever the chat was scrolled to.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView({ block: 'start' });
  }, []);
  return (
    <div ref={top} className="flex scroll-mt-4 flex-col gap-6">
      <dl className="flex flex-col gap-6">
        <Shown label={t('chat.forServer.question')}>
          <dd className="font-heading text-h1 wrap-anywhere text-ink">{turn.question}</dd>
        </Shown>
        {needs.length === 0 ? null : (
          <Shown label={t('chat.forServer.needs')}>
            {needs.map((code) => (
              <dd key={code} className="font-heading text-h1 text-ink">
                {chatNeedLabel(code)}
              </dd>
            ))}
          </Shown>
        )}
        {dishes.length > 0 ? (
          <Shown label={t('chat.forServer.dishes')}>
            {dishes.map((name) => (
              <dd key={name} className="font-heading text-h2 text-ink">
                {name}
              </dd>
            ))}
          </Shown>
        ) : needs.length > 0 ? (
          <Shown label={t('chat.forServer.kitchen')}>
            <dd className="font-heading text-h2 text-ink">{t('chat.forServer.noDishes')}</dd>
          </Shown>
        ) : null}
      </dl>
      <Button
        variant="secondary"
        fullWidth
        leadingIcon={<ArrowLeft aria-hidden="true" className="size-5" />}
        onClick={onBack}
      >
        {t('chat.forServer.back')}
      </Button>
    </div>
  );
}

function Shown({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-small font-semibold text-muted">{label}</dt>
      {children}
    </div>
  );
}
