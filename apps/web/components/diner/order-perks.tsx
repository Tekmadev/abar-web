import { t } from '@tekmadev/abar-shared/copy';
import { tOrderPerks } from '@tekmadev/abar-shared/copy/order-perks';
import type {
  OrderGift,
  OrderPerks as Perks,
  OrderPoints as Points,
} from '@tekmadev/abar-shared/schemas';
import { CircleCheck, Gift } from 'lucide-react';
import Link from 'next/link';

// The server-drawn banner: the kit's Banner is a client component that brings the copy catalogue.
import { BannerBase } from '@/components/ui/banner-base';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { orderClaimPath, type OrderPathNotes } from '@/lib/orders/paths';
import { asksToSignUp, claimLabel, pointsTitle, towardReward } from '@/lib/orders/perks';
import { claimOrderAction } from '@/lib/welcome/actions';
import { rewardPath } from '@/lib/welcome/flow';
import { rewardNames } from '@/lib/welcome/labels';

const HEADING = 'flex items-start gap-2 font-heading text-h3 text-balance';
const DONE = (
  <CircleCheck
    aria-hidden="true"
    className="mt-0.5 size-5 shrink-0 text-success"
    strokeWidth={2.5}
  />
);

/** How far these points take the guest toward something free here. Nothing without a reward. */
export function PointsProgress({ points }: { points: Points }) {
  const toward = towardReward(points);
  return toward === null ? null : (
    <Progress label={toward.title} value={toward.value} max={toward.price} showValue />
  );
}

function giftBody(gift: OrderGift, needs: Perks['needs']): string {
  if (gift.state !== 'offered') return tOrderPerks(`gift.${gift.state}Body`);
  if (needs === 'email') return tOrderPerks('gift.emailBody');
  return needs === 'claim' ? tOrderPerks('gift.signedUpBody') : tOrderPerks('gift.offeredBody');
}

/** The welcome gift: what it is, and where it has got to. */
function GiftPart({ gift, needs }: { gift: OrderGift; needs: Perks['needs'] }) {
  const { what } = rewardNames({ ...gift, points_spent: null });
  return (
    <div className="flex flex-col gap-3">
      {/* Read out when it changes, as the status above. */}
      <div aria-live="polite" className="flex flex-col gap-1">
        <h2 id="order-perks" className={HEADING}>
          {gift.state === 'given' ? (
            DONE
          ) : (
            <Gift aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
          )}
          {tOrderPerks(`gift.${gift.state}`)}
        </h2>
        <p className="text-body font-semibold text-pretty wrap-anywhere text-ink">{what}</p>
        <p className="text-body text-pretty text-muted">{giftBody(gift, needs)}</p>
      </div>
      {gift.reward_id === null ? null : (
        <Button asChild variant="secondary" fullWidth>
          <Link href={rewardPath(gift.reward_id)} prefetch={false}>
            {tOrderPerks('gift.open')}
          </Link>
        </Button>
      )}
    </div>
  );
}

/** The points, and how far they go. Beside a gift to sign up for, that says how to get both. */
function PointsPart({ points, perks }: { points: Points; perks: Perks }) {
  const { state } = points;
  const withGift = perks.gift !== null;
  const body =
    state !== 'offered'
      ? tOrderPerks(`points.${state}.body`)
      : perks.gift?.state === 'offered'
        ? null
        : perks.needs === 'claim'
          ? tOrderPerks('points.offered.signedUpBody')
          : tOrderPerks('points.offered.body');
  return (
    <div
      className={withGift ? 'flex flex-col gap-3 border-t border-line pt-4' : 'flex flex-col gap-3'}
    >
      <div aria-live="polite" className="flex flex-col gap-1">
        <h2 id={withGift ? undefined : 'order-perks'} className={HEADING}>
          {state === 'given' || state === 'billed' ? DONE : null}
          {pointsTitle(points)}
        </h2>
        {body === null ? null : <p className="text-body text-pretty text-muted">{body}</p>}
      </div>
      <PointsProgress points={points} />
    </div>
  );
}

export interface OrderPerksProps extends Pick<OrderPathNotes, 'claim' | 'googleLinked'> {
  /** What there is to say about what the order gives, or null. */
  perks: Perks | null;
  restaurant: string;
  orderId: string;
  /** The restaurant gives a welcome gift now, which this guest may have had before. */
  giftOnOffer: boolean;
}

/**
 * What an order gives its guest, on its page (A7): the welcome gift that comes with a first order,
 * and its points. A guest who ordered without an account signs up for them, or adds them with one
 * tap when they have an account by now. After that it says where they are, and the page, which asks
 * for news, shows them arrive. No script of its own.
 */
export function OrderPerks({
  perks,
  restaurant,
  orderId,
  giftOnOffer,
  claim = null,
  googleLinked = null,
}: OrderPerksProps) {
  const { needs = null, gift = null, points = null } = perks ?? {};
  // Claimed just now, and no gift came of it: the number had this restaurant's before.
  const hadGift = claim === 'claimed' && gift === null && giftOnOffer;
  return (
    <>
      {googleLinked === null ? null : (
        <BannerBase
          tone={googleLinked ? 'success' : 'info'}
          title={googleLinked ? t('welcome.googleLinked') : t('welcome.googleNotLinked')}
        />
      )}
      {hadGift ? <BannerBase title={tOrderPerks('gift.before')} /> : null}
      {perks === null || (gift === null && points === null) ? null : (
        <section
          aria-labelledby="order-perks"
          className="flex flex-col gap-4 rounded-card bg-surface p-4"
        >
          {gift === null ? null : <GiftPart gift={gift} needs={needs} />}
          {points === null ? null : <PointsPart points={points} perks={perks} />}
          {needs !== null && claim === 'failed' ? (
            <BannerBase tone="warning" title={tOrderPerks('failed')} />
          ) : null}
          {needs === 'claim' ? (
            <form action={claimOrderAction}>
              <input type="hidden" name="restaurantSlug" value={restaurant} />
              <input type="hidden" name="orderId" value={orderId} />
              <Button type="submit" fullWidth>
                {claimLabel(perks)}
              </Button>
            </form>
          ) : null}
          {asksToSignUp(perks) ? (
            <Button asChild fullWidth>
              {/* Its scripts are not loaded ahead: they would count against this page's budget. */}
              <Link href={orderClaimPath(restaurant, orderId)} prefetch={false}>
                {claimLabel(perks)}
              </Link>
            </Button>
          ) : null}
        </section>
      )}
    </>
  );
}
