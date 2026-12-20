'use client';

import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import type { DraftDish, DraftMenu } from '@tekmadev/abar-shared/schemas';
import { useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Modal } from '@/components/ui/modal';
import { TextButton } from '@/components/ui/text-button';
import { dishesOf, publishBlocks, saysNothingOfAllergens } from '@/lib/dashboard/menu-flow';

/** How many dishes a problem names before "and 4 more". */
const NAMED = 5;

/**
 * The last look before guests see a menu: what still stops it, with a way to each dish, then the
 * owner's tick that the allergens are right. The tick is asked every time (build plan, 9.2).
 */
export function PublishModal({
  open,
  draft,
  restaurantIsDraft,
  busy,
  problem,
  onClose,
  onOpenDish,
  onPublish,
}: {
  open: boolean;
  draft: DraftMenu;
  /** The restaurant itself is not open on Abar yet. */
  restaurantIsDraft: boolean;
  busy: boolean;
  problem: string | null;
  onClose: () => void;
  onOpenDish: (dish: DraftDish) => void;
  onPublish: () => void;
}) {
  const [checked, setChecked] = useState(false);
  const { empty, noPrice, needsReview } = publishBlocks(draft);
  const blocked = empty || noPrice.length > 0 || needsReview.length > 0;
  const silent = dishesOf(draft).filter(saysNothingOfAllergens);

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={
        blocked
          ? tStaff('menuPage.publish.blockedTitle')
          : tStaff('menuPage.publish.title', { menu: draft.name })
      }
      description={
        blocked
          ? undefined
          : tStaff(restaurantIsDraft ? 'menuPage.publish.bodyDraft' : 'menuPage.publish.body')
      }
      actions={
        blocked ? (
          <Button onClick={onClose}>{tStaff('menuPage.publish.backToMenu')}</Button>
        ) : (
          <>
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              {tStaff('menuPage.cancel')}
            </Button>
            <Button loading={busy} disabled={!checked} onClick={onPublish}>
              {tStaff('menuPage.publish.confirm')}
            </Button>
          </>
        )
      }
    >
      {problem === null ? null : <Banner tone="danger" title={problem} />}
      {blocked ? (
        <div className="flex flex-col gap-5">
          {empty ? <p className="text-body text-ink">{tStaff('menuPage.publish.empty')}</p> : null}
          <DishProblem
            title={tStaffPlural('menuPage.publish.noPrice', noPrice.length)}
            dishes={noPrice}
            onOpenDish={onOpenDish}
          />
          <DishProblem
            title={tStaffPlural('menuPage.publish.needsReview', needsReview.length)}
            dishes={needsReview}
            onOpenDish={onOpenDish}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {/* Not a reason to stop: a soda has none. The owner knows which dish this is about. */}
          <DishProblem
            title={tStaffPlural('menuPage.publish.noAllergens', silent.length)}
            dishes={silent}
            onOpenDish={onOpenDish}
          />
          <Checkbox
            card
            label={tStaff('menuPage.publish.check')}
            checked={checked}
            disabled={busy}
            onCheckedChange={(next) => {
              setChecked(next === true);
            }}
          />
        </div>
      )}
    </Modal>
  );
}

function DishProblem({
  title,
  dishes,
  onOpenDish,
}: {
  title: string;
  dishes: readonly DraftDish[];
  onOpenDish: (dish: DraftDish) => void;
}) {
  if (dishes.length === 0) return null;
  const more = dishes.length - NAMED;
  return (
    <div className="flex flex-col">
      <p className="text-body font-semibold text-ink">{title}</p>
      <ul className="flex flex-col">
        {dishes.slice(0, NAMED).map((dish) => (
          <li key={dish.id}>
            <TextButton
              size="touch"
              className="text-left wrap-anywhere"
              onClick={() => {
                onOpenDish(dish);
              }}
            >
              {dish.name}
            </TextButton>
          </li>
        ))}
      </ul>
      {more > 0 ? (
        <p className="text-small text-muted">{tStaff('menuPage.publish.more', { count: more })}</p>
      ) : null}
    </div>
  );
}
