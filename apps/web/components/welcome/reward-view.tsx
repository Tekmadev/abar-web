import { t } from '@tekmadev/abar-shared/copy';
import { effectiveRewardStatus, formatRewardCode } from '@tekmadev/abar-shared/rules';
import type { MyReward } from '@tekmadev/abar-shared/schemas';
import { defaultTheme } from '@tekmadev/abar-shared/theme';
import { Clock, Gift } from 'lucide-react';
import Link from 'next/link';

import { ThemeScope } from '@/components/theme/theme-scope';
// The server-drawn banner: the kit's Banner is a client component that brings the copy
// catalogue, which this page's script budget has no room for.
import { BannerBase } from '@/components/ui/banner-base';
import { Button } from '@/components/ui/button';
import { Tag } from '@/components/ui/tag';
import { mediaUrl } from '@/lib/restaurants/labels';
import { signOutToMenuAction } from '@/lib/welcome/actions';
import { rewardDate, rulesLines, timeLeft } from '@/lib/welcome/labels';
import { appSoonText } from '@/lib/welcome/text';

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
}

/**
 * A3: a reward, drawn on the server. The card wears the restaurant's colors; the code and its QR
 * sit on Abar's light page whatever the restaurant's scheme, because scanners need dark on light.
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
}: RewardViewProps) {
  const status = effectiveRewardStatus(reward, now);
  const active = status === 'active';
  const logo = mediaUrl(reward.logo_path, 'logo');
  const left = active ? timeLeft(reward.expires_at, now) : null;
  const rules = rulesLines(reward.rules_snapshot, currency);
  const title = !active
    ? reward.title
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

      <section
        aria-label={reward.title}
        className="flex flex-col gap-5 rounded-reward-card bg-header-bg p-6 text-on-header shadow-reward-card"
      >
        <div className="flex items-center gap-3">
          {logo === null ? (
            <span
              aria-hidden="true"
              className="flex size-12 shrink-0 items-center justify-center rounded-logo bg-surface font-heading text-h2 text-ink"
            >
              {reward.restaurant_name.charAt(0)}
            </span>
          ) : (
            // Logos come resized from Supabase Storage (`mediaUrl`), as on the menu.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logo}
              alt=""
              className="size-12 shrink-0 rounded-logo bg-surface object-cover"
            />
          )}
          <p className="min-w-0 flex-1 font-heading text-h3">{reward.restaurant_name}</p>
        </div>
        <div className="flex flex-col gap-2">
          {reward.rules_snapshot.kind === 'welcome' ? (
            <Tag variant="deal" icon={<Gift />} className="self-start">
              {t('welcome.badge')}
            </Tag>
          ) : null}
          <p className="font-heading text-h1">{reward.title}</p>
          {reward.reward_description === '' ? null : (
            <p className="text-body">{reward.reward_description}</p>
          )}
          <p className="text-small">{t('reward.forName', { name: reward.first_name })}</p>
        </div>

        {active ? (
          // Abar's light page: the code and the QR stay dark on light in every scheme.
          <ThemeScope theme={defaultTheme} className="rounded-card bg-surface p-5">
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-small text-muted">{t('code.yours')}</p>
              <p className="font-mono text-code-large text-ink">{formatRewardCode(reward.code)}</p>
              <RewardQr
                code={reward.code}
                label={t('qr.label', { label: reward.title })}
                className="size-44 text-ink"
              />
              <p className="text-small text-muted">{t('reward.showServer')}</p>
            </div>
          </ThemeScope>
        ) : (
          <p className="rounded-card bg-surface p-4 text-body text-ink">{ended}</p>
        )}

        {left === null ? null : (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small">
            <Clock aria-hidden="true" className="size-4" />
            <span className="font-semibold">{left}</span>
            <span aria-hidden="true">·</span>
            <span>{t('countdown.expires', { date: rewardDate(reward.expires_at, timeZone) })}</span>
          </p>
        )}
      </section>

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

      <form action={signOutToMenuAction} className="text-small text-muted">
        <input type="hidden" name="restaurant" value={reward.restaurant_slug} />
        {t('welcome.signedInAs', { name: reward.first_name })}{' '}
        <button
          type="submit"
          className="rounded-checkbox font-semibold text-ink underline underline-offset-2 focus-visible:focus-ring"
        >
          {t('welcome.notYou')} {t('welcome.signOut')}
        </button>
      </form>
    </main>
  );
}
