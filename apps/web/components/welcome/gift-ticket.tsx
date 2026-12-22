import { defaultTheme } from '@tekmadev/abar-shared/theme';
import type { ReactNode } from 'react';

import { ThemeScope } from '@/components/theme/theme-scope';
import { cn } from '@/lib/cn';

/** A gift in more letters than this takes the smaller heading, so it stays three lines or so. */
const LONG_TITLE = 60;

export interface GiftTicketProps {
  /** What the ticket is, for screen readers ("Welcome gift", or the reward itself). */
  label: string;
  restaurantName: string;
  /** The restaurant's logo (`mediaUrl(..., 'logo')`), or null for its first letter. */
  logo: string | null;
  /** What the guest gets: the ticket's one big line. */
  title: string;
  /** The claim page's ticket is its main heading; the reward page has its own. */
  titleAs?: 'h1' | 'p';
  /** A second line under it: where a gift is from, or more about a reward. */
  description?: string;
  /** "For Sam, on your next visit", once the gift is someone's. */
  forLine?: string;
  /** The tear-off part: the code to show, or what the gift asks before it is claimed. */
  stub: ReactNode;
  className?: string;
}

/**
 * The welcome gift as a ticket (Impeccable pass, changes E and F): the restaurant's colours on
 * top, then a stub torn along two notches. On the claim page the stub says what the gift asks;
 * on the reward it holds the code and its QR. The stub is always Abar's light paper, whatever
 * the restaurant's scheme, because scanners need dark on light. The notches take the page's
 * own colour, so the ticket looks cut wherever it sits. A server component: no script.
 */
export function GiftTicket({
  label,
  restaurantName,
  logo,
  title,
  titleAs: Title = 'p',
  description = '',
  forLine,
  stub,
  className,
}: GiftTicketProps) {
  return (
    <section
      aria-label={label}
      // overflow-hidden keeps each notch's inner half only: the page's colour cut into the ticket.
      className={cn('relative overflow-hidden rounded-reward-card shadow-reward-card', className)}
    >
      <div className="flex flex-col gap-5 rounded-t-reward-card bg-header-bg p-6 pb-7 text-on-header">
        <div className="flex flex-wrap items-center gap-3">
          {logo === null ? (
            <span
              aria-hidden="true"
              className="flex size-12 shrink-0 items-center justify-center rounded-logo bg-surface font-heading text-h2 text-ink"
            >
              {restaurantName.charAt(0)}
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
          {/* Beside the logo where a name has room, below it with large text. */}
          <p className="min-w-0 flex-1 basis-32 font-heading text-h3 wrap-anywhere">
            {restaurantName}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Title
            className={cn(
              'font-heading text-balance wrap-anywhere',
              title.length > LONG_TITLE ? 'text-h2' : 'text-h1',
            )}
          >
            {title}
          </Title>
          {description === '' ? null : <p className="text-body text-pretty">{description}</p>}
          {forLine === undefined ? null : <p className="text-small">{forLine}</p>}
        </div>
      </div>
      {/* Where the stub tears off: a notch on each side, in the page's colour. */}
      <div aria-hidden="true" className="relative">
        <span className="absolute top-0 -left-4 size-8 -translate-y-1/2 rounded-pill bg-bg" />
        <span className="absolute top-0 -right-4 size-8 -translate-y-1/2 rounded-pill bg-bg" />
      </div>
      <ThemeScope
        theme={defaultTheme}
        className="rounded-b-reward-card border-t-2 border-dashed border-line bg-surface px-6 py-5"
      >
        {stub}
      </ThemeScope>
    </section>
  );
}
