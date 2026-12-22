import { t } from '@tekmadev/abar-shared/copy';
import { effectiveRewardStatus, formatRewardCode } from '@tekmadev/abar-shared/rules';
import type { MyReward } from '@tekmadev/abar-shared/schemas';
import { Clock } from 'lucide-react';
import Link from 'next/link';

// The server-drawn banner: the kit's Banner is a client component that brings the copy
// catalogue, which this page's script budget has no room for.
import { BannerBase } from '@/components/ui/banner-base';
import { Button } from '@/components/ui/button';
import { TextButton } from '@/components/ui/text-button';
import { mediaUrl } from '@/lib/restaurants/labels';
import { signOutToMenuAction } from '@/lib/welcome/actions';
import { rewardDate, rewardNames, rulesLines, timeLeft } from '@/lib/welcome/labels';
import { appSoonText, emailAskText } from '@/lib/welcome/text';

import { EmailAsk } from './email-ask';
import { GiftTicket } from './gift-ticket';
import { RewardQr } from './reward-qr';
import { RewardViewed } from './reward-viewed';
import { SaveToApp } from './save-to-app';

export interface RewardViewProps {
  reward: MyReward;
  now: Date;
  /** The restaurant's time zone and currency, for dates and amounts. */
  timeZone: string;
  currency: string;
  /** How the diner got here (lib/welcome/flow.ts, `rewardPath`). */
  note: 'new' | 'again' | null;
  /** Right after connecting Google to this account: whether it worked; else null. */
  googleLinked?: boolean | null;
  /**
   * Whether the diner's account has an email. A new gift's page asks for one when it has none;
   * leave it out when that is not known, and nothing is asked.
   */
  hasEmail?: boolean;
}

/**
 * A3: a reward, drawn on the server, as a ticket (`GiftTicket`): the restaurant's colours on top,
 * and a stub on Abar's light paper with the code and its QR, because scanners need dark on light.
 * An active reward shows its code, QR and time left; a used, expired or cancelled one says so
 * and hides them.
 */
export function RewardView({
  reward,
  now,
  timeZone,
  currency,
  note,
  googleLinked = null,
  hasEmail,
}: RewardViewProps) {
  const status = effectiveRewardStatus(reward, now);
  const active = status === 'active';
  const logo = mediaUrl(reward.logo_path, 'logo');
  const left = active ? timeLeft(reward.expires_at, now) : null;
  const rules = rulesLines(reward.rules_snapshot, currency);
  const { what, more } = rewardNames(reward);
  const title =
    status !== 'active'
      ? t(`reward.ended.${status}`)
      : note === 'again'
        ? t('reward.alreadyTitle')
        : t('reward.readyTitle');
  const ended =
    status === 'redeemed' && reward.redeemed_at !== null
      ? t('reward.redeemed', { date: rewardDate(reward.redeemed_at, timeZone) })
      : status === 'expired'
        ? t('reward.expired', { date: rewardDate(reward.expires_at, timeZone) })
        : status === 'void'
          ? t('reward.void')
          : null;

  return (
    <main id="main" className="mx-auto flex w-full max-w-phone flex-col gap-6 px-screen pt-6 pb-12">
      <RewardViewed restaurant={reward.restaurant_slug} status={status} fresh={note === 'new'} />
      <h1 className="font-heading text-h1">{title}</h1>
      {googleLinked === null ? null : (
        <BannerBase
          tone={googleLinked ? 'success' : 'info'}
          title={googleLinked ? t('welcome.googleLinked') : t('welcome.googleNotLinked')}
        />
      )}

      <GiftTicket
        label={what}
        restaurantName={reward.restaurant_name}
        logo={logo}
        title={what}
        description={more}
        forLine={t('reward.forName', { name: reward.first_name })}
        stub={
          active ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-small text-muted">{t('code.yours')}</p>
              <p className="font-mono text-code-large text-ink">{formatRewardCode(reward.code)}</p>
              <RewardQr
                code={reward.code}
                label={t('qr.label', { label: what })}
                className="size-44 text-ink"
              />
              <p className="text-small text-balance text-muted">{t('reward.showServer')}</p>
              {left === null ? null : (
                <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 self-stretch border-t border-line pt-3 text-small text-ink">
                  <Clock aria-hidden="true" className="size-4" />
                  <span className="font-semibold">{left}</span>{' '}
                  <span>
                    {t('countdown.expires', { date: rewardDate(reward.expires_at, timeZone) })}
                  </span>
                </p>
              )}
            </div>
          ) : (
            <p className="text-body text-ink">{ended}</p>
          )
        }
      />

      {rules.length === 0 ? null : (
        <ul className="flex flex-col gap-1 text-small text-muted">
          {rules.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-3">
        <Button asChild size="lg" fullWidth>
          {/* The menu's scripts are not loaded ahead: they would count against this page's
              script budget (see lighthouserc.cjs). */}
          <Link href={`/r/${reward.restaurant_slug}`} prefetch={false}>
            {t('reward.seeMenu')}
          </Link>
        </Button>
        {active ? <SaveToApp label={t('reward.saveToApp')} soon={appSoonText()} /> : null}
      </div>

      {note === 'new' && hasEmail !== undefined ? (
        <EmailAsk text={emailAskText()} known={hasEmail} restaurant={reward.restaurant_slug} />
      ) : null}

      <form action={signOutToMenuAction} className="text-small text-muted">
        <input type="hidden" name="restaurant" value={reward.restaurant_slug} />
        {t('welcome.signedInAs', { name: reward.first_name })}{' '}
        <TextButton type="submit">
          {t('welcome.notYou')} {t('welcome.signOut')}
        </TextButton>
      </form>
    </main>
  );
}
