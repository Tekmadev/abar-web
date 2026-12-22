import { t } from '@tekmadev/abar-shared/copy';
import { type DinerOrderStep, dinerOrderStep, isActiveOrder } from '@tekmadev/abar-shared/rules';
import type {
  OrderPerks as Perks,
  PlacedOrder,
  RestaurantProfile,
} from '@tekmadev/abar-shared/schemas';
import { CircleCheck, HandCoins, MapPin } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { StatusIcon, type Tone } from '@/components/ui/status-icon';
import { Stepper } from '@/components/ui/stepper';
import { Tag } from '@/components/ui/tag';
import { menuPathFor, placedChoices } from '@/lib/orders/labels';
import type { OrderPathNotes } from '@/lib/orders/paths';
import { formatMoney } from '@/lib/restaurants/labels';

import { OrderLive } from './order-live';
import { OrderPerks } from './order-perks';

/** The steps a diner follows, in order; `cancelled` stands apart. */
const STEPS = ['received', 'preparing', 'ready', 'served'] as const;

const TONE: Record<DinerOrderStep, Tone> = {
  received: 'info',
  preparing: 'info',
  ready: 'success',
  served: 'success',
  cancelled: 'danger',
};

export interface OrderViewProps {
  order: PlacedOrder;
  profile: Pick<RestaurantProfile, 'slug' | 'name'>;
  /** What there is to say about what it gives, the welcome gift and points, or null. */
  perks: Perks | null;
  /** The restaurant gives a welcome gift now. */
  giftOnOffer: boolean;
  /** What just happened, from the page's address (`readOrderNotes`). */
  notes?: OrderPathNotes;
}

/**
 * A7: one of the diner's orders, drawn on the server in the restaurant's colours. The number to
 * tell staff, where it has got to, what it gives, what was ordered and what to pay at the table.
 * While it is in progress, `OrderLive` asks for the page again every few seconds.
 */
export function OrderView({ order, profile, perks, giftOnOffer, notes = {} }: OrderViewProps) {
  const { fresh = false, claim = null, googleLinked = null } = notes;
  const step = dinerOrderStep(order.status);
  const cancelled = step === 'cancelled';
  // Served is the last step, done: every step shows a check.
  const current = step === 'served' ? STEPS.length : STEPS.indexOf(step as (typeof STEPS)[number]);
  const live = isActiveOrder(order.status);

  return (
    <main id="main" className="mx-auto flex w-full max-w-phone flex-col gap-6 px-screen pt-6 pb-12">
      <OrderLive
        restaurant={profile.slug}
        status={order.status}
        fresh={fresh}
        live={live}
        claimed={claim === 'claimed'}
        gift={perks?.gift?.state ?? 'none'}
        points={perks?.points?.state ?? 'none'}
      />

      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-3 font-heading text-h1 text-balance">
          {fresh && !cancelled ? (
            <CircleCheck
              aria-hidden="true"
              className="size-8 shrink-0 animate-pop-in text-success"
              strokeWidth={2.5}
            />
          ) : null}
          {fresh ? t('order.placedTitle') : t('order.activeTitle', { restaurant: profile.name })}
        </h1>
        {fresh ? <p className="text-body text-muted">{profile.name}</p> : null}
      </div>

      <section
        aria-labelledby="order-number"
        className="flex flex-col gap-5 rounded-card bg-surface p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p id="order-number" className="flex flex-col gap-1">
            <span className="sr-only">{t('order.number', { number: order.daily_number })}</span>
            <span aria-hidden="true" className="text-small font-semibold text-muted">
              {t('order.numberLabel')}
            </span>
            <span aria-hidden="true" className="font-mono text-code-large text-ink">
              {t('order.numberShort', { number: order.daily_number })}
            </span>
          </p>
          {order.table_label === null ? null : (
            <Tag variant="primary" icon={<MapPin />}>
              {t('cart.table', { table: order.table_label })}
            </Tag>
          )}
        </div>

        {cancelled ? null : (
          <Stepper
            label={t('order.progress')}
            steps={STEPS.map((name) => t(`order.status.${name}`))}
            current={current}
          />
        )}

        {/* Read out when it changes: the page refreshes itself while the order is in progress. */}
        <div aria-live="polite" className="flex flex-col gap-1">
          <p
            className={
              cancelled
                ? 'flex items-start gap-2 font-semibold text-danger'
                : 'flex items-start gap-2 font-semibold text-ink'
            }
          >
            <StatusIcon tone={TONE[step]} className="mt-0.5" />
            {t(`order.statusDetail.${step}`)}
          </p>
          {cancelled && order.cancel_reason !== null ? (
            <p className="pl-7 text-small text-muted">{order.cancel_reason}</p>
          ) : null}
        </div>
        {live ? <p className="text-caption text-muted">{t('order.liveHint')}</p> : null}
      </section>

      <OrderPerks
        perks={perks}
        restaurant={profile.slug}
        orderId={order.id}
        giftOnOffer={giftOnOffer}
        claim={claim}
        googleLinked={googleLinked}
      />

      <section aria-labelledby="order-lines" className="flex flex-col gap-4">
        <h2 id="order-lines" className="font-heading text-h3">
          {t('cart.title')}
        </h2>
        <ul className="flex flex-col">
          {order.items.map((item, index) => {
            const choices = placedChoices(item);
            return (
              <li
                // Lines have no id of their own, and their order never changes.
                key={index}
                className={index > 0 ? 'flex gap-3 border-t border-line py-3' : 'flex gap-3 py-3'}
              >
                <span className="w-8 shrink-0 font-semibold text-ink tabular-nums">
                  {t('order.quantity', { count: item.quantity })}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-semibold text-ink">{item.name_snapshot}</span>
                  {choices === null ? null : (
                    <span className="text-small text-muted">{choices}</span>
                  )}
                  {item.notes === null ? null : (
                    <span className="text-small text-muted">{item.notes}</span>
                  )}
                </span>
                <span className="shrink-0 text-ink tabular-nums">
                  {formatMoney(item.line_total_cents, order.currency)}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="flex items-baseline justify-between gap-3 border-t border-line pt-3 text-ink">
          <span className="text-small text-muted">{t('cart.subtotal')}</span>
          <span className="font-heading text-h3 tabular-nums">
            {formatMoney(order.subtotal_cents, order.currency)}
          </span>
        </p>
        {order.notes === null ? null : (
          <div className="flex flex-col gap-1">
            <h3 className="text-small font-semibold text-ink">{t('cart.notesLabel')}</h3>
            <p className="text-body text-pretty text-ink">{order.notes}</p>
          </div>
        )}
        {cancelled ? null : (
          <div className="flex items-start gap-3">
            <HandCoins aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink" />
            <p className="flex flex-col">
              <span className="font-semibold text-ink">{t('cart.payAtTable')}</span>
              <span className="text-small text-muted">{t('cart.payAtTableBody')}</span>
            </p>
          </div>
        )}
      </section>

      <Button asChild size="lg" variant="secondary" fullWidth>
        {/* The menu's scripts are not loaded ahead: they would count against this page's
            script budget (see lighthouserc.cjs). */}
        <Link href={menuPathFor(profile.slug, order.table_label)} prefetch={false}>
          {t('order.backToMenu')}
        </Link>
      </Button>
    </main>
  );
}
