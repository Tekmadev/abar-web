'use client';

import { tStaff, tStaffPlural } from '@tekmadev/abar-shared/copy/staff';
import { dinerTags, priceLabel } from '@tekmadev/abar-shared/rules';
import type {
  DraftChoice,
  DraftDish,
  DraftMenu,
  DraftSection,
} from '@tekmadev/abar-shared/schemas';
import { CircleQuestionMark } from 'lucide-react';
import { type SubmitEvent, useId, useState } from 'react';

import { DishFactsLine } from '@/components/diner/parts';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FieldError } from '@/components/ui/field-base';
import { MoneyInput } from '@/components/ui/money-input';
import { TextButton } from '@/components/ui/text-button';
import {
  asGuestsSee,
  checkDish,
  dishProblem,
  reviewBy,
  reviewQuestions,
  typedDish,
  typedMoney,
} from '@/lib/dashboard/menu-flow';
import { dishFacts, formatMoney, priceText } from '@/lib/restaurants/labels';

import { dishProblemText, reviewQuestionTexts } from './menu-words';

/** A dish the owner agrees with; `price` when they typed another one. */
export interface Agreed {
  dish: DraftDish;
  sectionId: string;
  price: string | null;
}

export interface ReviewListProps {
  draft: DraftMenu;
  /** The sections with dishes to check, and those dishes. */
  sections: readonly { section: DraftSection; items: readonly DraftDish[] }[];
  currency: string;
  /** What went wrong with agreeing, at the dish it was about (null: at the button for all). */
  problem: { dishId: string | null; text: string } | null;
  onAgree: (agreed: readonly Agreed[]) => void;
  onOpen: (dishId: string, sectionId: string) => void;
}

/**
 * The dishes of a menu read from a file that their owner still has to look at: what is asked about
 * each, its price right there, and one button to agree. A dish that is agreed with leaves the list.
 */
export function ReviewList({
  draft,
  sections,
  currency,
  problem,
  onAgree,
  onOpen,
}: ReviewListProps) {
  /** Prices typed and not saved, by dish. */
  const [prices, setPrices] = useState<Readonly<Record<string, string>>>({});
  const changed = (dish: DraftDish) => {
    const typed = prices[dish.id];
    return typed !== undefined && typed !== typedMoney(dish.base_price_cents);
  };
  // Without those that need a price or a change first, or whose new price is not saved yet.
  const rest = sections.flatMap(({ section, items }) =>
    items
      .filter(
        (dish) =>
          dishProblem(dish) === 'needsReview' && reviewBy(dish) !== 'page' && !changed(dish),
      )
      .map((dish) => ({ dish, sectionId: section.id, price: null })),
  );

  const shown = sections.reduce((sum, { items }) => sum + items.length, 0);

  return (
    <>
      {sections.map(({ section, items }) => (
        <Card asChild padding="none" key={section.id}>
          <section aria-labelledby={`review-${section.id}`}>
            <h2
              id={`review-${section.id}`}
              className="px-4 pt-4 pb-3 font-heading text-h2 wrap-anywhere text-ink sm:px-5"
            >
              {section.name}
            </h2>
            <ul className="flex flex-col divide-y divide-line border-t border-line">
              {items.map((dish) => (
                <ReviewRow
                  key={dish.id}
                  dish={dish}
                  choices={draft.choices}
                  currency={currency}
                  price={prices[dish.id] ?? typedMoney(dish.base_price_cents)}
                  onPrice={(price) => {
                    setPrices((last) => ({ ...last, [dish.id]: price }));
                  }}
                  problem={problem?.dishId === dish.id ? problem.text : null}
                  onAgree={() => {
                    onAgree([
                      {
                        dish,
                        sectionId: section.id,
                        price: changed(dish) ? (prices[dish.id] ?? null) : null,
                      },
                    ]);
                  }}
                  onOpen={() => {
                    onOpen(dish.id, section.id);
                  }}
                />
              ))}
            </ul>
          </section>
        </Card>
      ))}
      {rest.length < 2 ? null : (
        // At the end, so that the owner has seen them.
        <div className="flex flex-col items-start gap-2">
          <Button
            variant="secondary"
            data-review-all
            onClick={() => {
              onAgree(rest);
            }}
          >
            {tStaffPlural(
              rest.length === shown
                ? 'menuPage.editor.review.all'
                : 'menuPage.editor.review.others',
              rest.length,
            )}
          </Button>
          {problem !== null && problem.dishId === null ? (
            <div role="alert">
              <FieldError id="review-all-error">{problem.text}</FieldError>
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}

function ReviewRow({
  dish,
  choices,
  currency,
  price,
  onPrice,
  problem,
  onAgree,
  onOpen,
}: {
  dish: DraftDish;
  choices: readonly DraftChoice[];
  currency: string;
  /** As it is typed now. */
  price: string;
  onPrice: (price: string) => void;
  problem: string | null;
  onAgree: () => void;
  onOpen: () => void;
}) {
  const id = useId();
  const [priceProblem, setPriceProblem] = useState(false);
  const questions = reviewQuestions(dish);
  const by = reviewBy(dish);
  // With what was read about diets and allergens, though nobody confirmed it: this is who checks it.
  const item = asGuestsSee({
    ...dish,
    tags: dish.tags.map((tag) => ({ ...tag, confirmed: true })),
  });
  // A price that was typed is saved; the one that was read is agreed with.
  const savesPrice =
    by === 'price' &&
    (dish.base_price_cents === null || price !== typedMoney(dish.base_price_cents));
  const names = { dish: dish.name };
  const asks = (...about: (typeof questions)[number][]) =>
    questions.some((question) => about.includes(question));

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (by === 'price') {
      const { dish: input, problems } = checkDish(dish.id, { ...typedDish(dish, ''), price });
      const wrong = problems.includes('price') || input.base_price_cents === null;
      setPriceProblem(wrong);
      if (wrong) {
        event.currentTarget.querySelector('input')?.focus();
        return;
      }
    }
    onAgree();
  };

  return (
    <li className="flex flex-col gap-3 p-4 sm:px-5 md:flex-row md:justify-between md:gap-8">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="text-body font-semibold wrap-anywhere text-ink">{dish.name}</h3>
        {dish.description === null ? null : (
          <p className="max-w-prose text-small text-pretty text-muted">{dish.description}</p>
        )}
        <DishFactsLine
          // The field beside it has the price.
          price={by === 'price' ? '' : priceText(priceLabel(item), currency)}
          facts={dishFacts(item, dinerTags(item))}
          state={null}
        />
        {asks('sizes', 'price') && dish.variants.length > 0 ? (
          <p className="text-small text-ink">
            {dish.variants
              .map((size) => `${size.name} ${formatMoney(size.price_cents, currency, true)}`)
              .join(' · ')}
          </p>
        ) : null}
        {asks('choices')
          ? choices
              .filter((choice) => dish.choice_ids.includes(choice.id))
              .map((choice) => (
                <p key={choice.id} className="text-small text-ink">
                  <span className="font-semibold">{choice.name}:</span>{' '}
                  {choice.options
                    .map((option) =>
                      option.price_delta_cents === 0
                        ? option.name
                        : `${option.name} ${option.price_delta_cents > 0 ? '+' : ''}${formatMoney(option.price_delta_cents, currency, true)}`,
                    )
                    .join(', ')}
                </p>
              ))
          : null}
        <ul id={`${id}-asked`} className="flex flex-col gap-1 pt-1">
          {reviewQuestionTexts(dish).map((question) => (
            <li key={question} className="flex items-start gap-2 text-small font-semibold text-ink">
              <CircleQuestionMark aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {question}
            </li>
          ))}
        </ul>
      </div>
      <form
        noValidate
        onSubmit={submit}
        className="flex flex-col items-start gap-1 md:shrink-0 md:items-end"
      >
        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          {by === 'price' ? (
            <MoneyInput
              label={tStaff('menuPage.editor.review.price', names)}
              className="w-28 gap-0 sm:w-32 [&>label]:sr-only"
              currency={currency}
              value={price}
              aria-invalid={priceProblem ? true : undefined}
              aria-describedby={priceProblem ? `${id}-price` : undefined}
              onValueChange={(next) => {
                setPriceProblem(false);
                onPrice(next);
              }}
            />
          ) : null}
          {by === 'page' ? (
            <Button
              variant="secondary"
              data-review={dish.id}
              data-dish={dish.id}
              aria-label={tStaff('menuPage.editor.review.fixNamed', names)}
              aria-describedby={`${id}-asked`}
              onClick={onOpen}
            >
              {tStaff('menuPage.editor.review.fix')}
            </Button>
          ) : (
            <Button
              type="submit"
              variant="secondary"
              // On the narrowest phones the price, this and "Edit" share a line.
              className="max-sm:px-4"
              data-review={dish.id}
              aria-label={tStaff(
                savesPrice
                  ? 'menuPage.editor.review.savePriceNamed'
                  : 'menuPage.editor.review.rightNamed',
                names,
              )}
              aria-describedby={`${id}-asked`}
            >
              {tStaff(
                savesPrice ? 'menuPage.editor.review.savePrice' : 'menuPage.editor.review.right',
              )}
            </Button>
          )}
          {by === 'page' ? null : (
            <TextButton
              size="touch"
              className="px-2"
              data-dish={dish.id}
              aria-label={tStaff('menuPage.editor.review.editNamed', names)}
              onClick={onOpen}
            >
              {tStaff('menuPage.editor.review.edit')}
            </TextButton>
          )}
        </div>
        {priceProblem || problem !== null ? (
          <div role="alert">
            <FieldError id={`${id}-price`}>
              {priceProblem ? dishProblemText('price', currency) : problem}
            </FieldError>
          </div>
        ) : null}
      </form>
    </li>
  );
}
