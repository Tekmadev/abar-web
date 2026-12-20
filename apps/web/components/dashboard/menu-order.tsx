'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { DraftMenu } from '@tekmadev/abar-shared/schemas';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button, IconButton } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { keepFocusInView } from '@/components/ui/keep-focus-in-view';
import { sortMenuAction } from '@/lib/dashboard/menu-actions';
import {
  canMoveDish,
  dishesOf,
  isChanged,
  menuAnswer,
  type MenuOrder,
  moveDish,
  moveSection,
  orderOf,
} from '@/lib/dashboard/menu-flow';

import { menuProblemText } from './menu-words';

/**
 * Puts sections and dishes in another order with arrows, which work with a finger, a mouse, a
 * keyboard and a screen reader alike. Saved in one go.
 */
export function MenuOrderView({
  draft,
  onClose,
  onDone,
}: {
  draft: DraftMenu;
  onClose: () => void;
  onDone: () => void;
}) {
  const [order, setOrder] = useState<MenuOrder>(() => orderOf(draft));
  const [said, setSaid] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  /** The arrow that was pressed. Moving its row in the page takes the focus away from it. */
  const pressed = useRef<{ id: string; by: -1 | 1 } | null>(null);

  useEffect(() => {
    const last = pressed.current;
    pressed.current = null;
    if (last === null) return;
    const arrow = (by: -1 | 1) =>
      listRef.current?.querySelector<HTMLButtonElement>(
        `[data-move="${last.id}"][data-by="${String(by)}"]:not(:disabled)`,
      );
    (arrow(last.by) ?? arrow(last.by === 1 ? -1 : 1))?.focus();
  }, [order]);

  const dishes = new Map(dishesOf(draft).map((dish) => [dish.id, dish.name]));
  const sections = new Map(draft.sections.map((section) => [section.id, section.name]));
  const nameOf = (names: Map<string, string>, id: string) => names.get(id) ?? '';

  const shiftSection = (id: string, by: -1 | 1) => {
    const next = moveSection(order, id, by);
    pressed.current = { id, by };
    setOrder(next);
    setSaid(
      tStaff('menuPage.editor.order.moved', {
        name: nameOf(sections, id),
        place: next.findIndex((section) => section.id === id) + 1,
        count: next.length,
      }),
    );
  };
  const shiftDish = (id: string, by: -1 | 1) => {
    const next = moveDish(order, id, by);
    pressed.current = { id, by };
    setOrder(next);
    const from = order.find((section) => section.dishIds.includes(id));
    const to = next.find((section) => section.dishIds.includes(id));
    if (to === undefined) return;
    const place = {
      name: nameOf(dishes, id),
      place: to.dishIds.indexOf(id) + 1,
      count: to.dishIds.length,
    };
    setSaid(
      from?.id === to.id
        ? tStaff('menuPage.editor.order.moved', place)
        : tStaff('menuPage.editor.order.movedTo', { ...place, section: nameOf(sections, to.id) }),
    );
  };

  const save = async () => {
    if (!isChanged(order, orderOf(draft))) {
      onClose();
      return;
    }
    setBusy(true);
    setProblem(null);
    const result = await menuAnswer(
      sortMenuAction(
        draft.id,
        order.map((section) => ({ section_id: section.id, item_ids: [...section.dishIds] })),
      ),
    );
    setBusy(false);
    if (result.ok) onDone();
    else setProblem(menuProblemText(result.error));
  };

  return (
    <div ref={keepFocusInView} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-h1 text-ink">{tStaff('menuPage.editor.order.title')}</h1>
        <p className="text-body text-pretty text-muted">{tStaff('menuPage.editor.order.body')}</p>
      </div>
      {problem === null ? null : <Banner tone="danger" title={problem} />}
      <p role="status" className="sr-only">
        {said}
      </p>
      {/* The margin keeps the arrow in focus clear of the bar below (WCAG 2.4.11). */}
      <div ref={listRef} className="flex max-w-3xl flex-col gap-4 **:scroll-mb-24">
        {order.map((section, index) => {
          const name = nameOf(sections, section.id);
          return (
            <Card key={section.id} asChild padding="none">
              <section aria-label={name}>
                <div className="flex items-center py-1 pr-2 pl-4">
                  <h2 className="min-w-0 flex-1 truncate font-heading text-h3 text-ink">{name}</h2>
                  <Arrows
                    id={section.id}
                    name={name}
                    busy={busy}
                    up={index > 0}
                    down={index < order.length - 1}
                    onMove={shiftSection}
                  />
                </div>
                {section.dishIds.length === 0 ? (
                  <p className="border-t border-line px-4 py-3 text-small text-muted">
                    {tStaff('menuPage.editor.noDishes')}
                  </p>
                ) : (
                  <ul>
                    {section.dishIds.map((id) => (
                      <li key={id} className="flex items-center border-t border-line pr-2 pl-4">
                        <span className="min-w-0 flex-1 truncate text-body text-ink">
                          {nameOf(dishes, id)}
                        </span>
                        <Arrows
                          id={id}
                          name={nameOf(dishes, id)}
                          busy={busy}
                          up={canMoveDish(order, id, -1)}
                          down={canMoveDish(order, id, 1)}
                          onMove={shiftDish}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </Card>
          );
        })}
      </div>
      <div className="sticky bottom-0 z-10 -mx-screen -mb-6 flex items-center gap-2 border-t border-line bg-surface px-screen py-3 lg:-mx-9 lg:-mb-8 lg:px-9">
        <Button loading={busy} className="max-sm:flex-1" onClick={() => void save()}>
          {tStaff('menuPage.editor.order.save')}
        </Button>
        <Button variant="tertiary" disabled={busy} onClick={onClose}>
          {tStaff('menuPage.cancel')}
        </Button>
      </div>
    </div>
  );
}

/** Up and down, for a section or a dish. At either end the arrow that does nothing is off. */
function Arrows({
  id,
  name,
  busy,
  up,
  down,
  onMove,
}: {
  id: string;
  name: string;
  busy: boolean;
  up: boolean;
  down: boolean;
  onMove: (id: string, by: -1 | 1) => void;
}) {
  return (
    <>
      <IconButton
        data-move={id}
        data-by={-1}
        label={tStaff('menuPage.editor.order.up', { name })}
        icon={<ArrowUp />}
        variant="quiet"
        disabled={busy || !up}
        onClick={() => {
          onMove(id, -1);
        }}
      />
      <IconButton
        data-move={id}
        data-by={1}
        label={tStaff('menuPage.editor.order.down', { name })}
        icon={<ArrowDown />}
        variant="quiet"
        disabled={busy || !down}
        onClick={() => {
          onMove(id, 1);
        }}
      />
    </>
  );
}
