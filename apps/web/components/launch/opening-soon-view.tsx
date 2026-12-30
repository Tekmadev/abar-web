import { t } from '@tekmadev/abar-shared/copy';
import { tLaunch } from '@tekmadev/abar-shared/copy/launch';
import { ABAR_INSTAGRAM_URL } from '@tekmadev/abar-shared/rules';

import { AbarLogo } from '@/components/brand/abar-logo';
import { AboutSection } from '@/components/launch/about-section';
import { InstagramGlyph } from '@/components/launch/instagram-glyph';
import { LaunchPicture } from '@/components/launch/launch-picture';
import { LeadFormLoader } from '@/components/leads/lead-form-loader';
import { buttonVariants } from '@/components/ui/button-variants';
import { GiftTicket } from '@/components/welcome/gift-ticket';
import type { LeadFormSetup } from '@/lib/leads/config';
import { LEAD_FORM_ANCHOR } from '@/lib/leads/state';
import { leadFormText } from '@/lib/leads/text';
import type { SiteCopyright } from '@/lib/legal/copyright';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/routing/prelaunch';

/**
 * The opening-soon page (app/opening-soon), and its preview with the lead form on
 * (app/dev/opening-soon). A server component: the copy is read here, so the lead form's own
 * code carries none. No Bengali text for now (Shajeed).
 *
 * Told with pictures, in three parts (Shajeed, 2026-12-20: more pictures than words, short, and
 * exciting for owners and for guests): the Abar mark as a real table coming up like the sun, the
 * gift a guest gets, then restaurants, with the lead form when it is on. The opening's button
 * takes owners straight to the form. Last, what Abar is, in a line, with four questions that open
 * (`AboutSection`). docs/DESIGN.md, "The opening-soon page".
 *
 * `legalLinks`: this build publishes /privacy and /terms (lib/legal/page-view.ts), so the
 * page links to both at its foot, where every visitor can find them, whether or not they
 * open the form. Plain links: they add no JavaScript. Below them, `copyright` names the company
 * behind Abar (lib/legal/copyright.ts); the form itself names Abar. The foot always links to
 * Abar on Instagram, with the icon alone (Shajeed, 2026-12-15); its label names the account.
 */
const FOOTER_LINK =
  'inline-flex min-h-touch items-center rounded-checkbox text-small text-muted underline underline-offset-2 hover:text-ink focus-visible:focus-ring';

export function OpeningSoonView({
  leadForm,
  legalLinks = false,
  copyright,
}: {
  leadForm?: LeadFormSetup;
  legalLinks?: boolean;
  copyright?: SiteCopyright;
}) {
  return (
    <div className="relative flex min-h-dvh flex-col">
      {/* Over the opening, which keeps its space at the top. With large text it takes two lines,
          so there it stands above the opening. */}
      <header className="absolute inset-x-0 top-0 z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-screen pt-6 large-text:static">
        <AbarLogo size="lg" priority />
        <p className="font-heading text-h3 text-ink">{tLaunch('badge')}</p>
      </header>

      <main id="main" className="flex-1">
        <section
          aria-labelledby="opening-heading"
          // On a phone not the whole screen: the yellow at its foot says that there is more.
          className="relative flex min-h-[92svh] flex-col overflow-hidden md:min-h-svh"
        >
          <div className="mx-auto flex w-full max-w-4xl flex-col items-center gap-4 px-screen pt-28 text-center large-text:pt-8">
            <h1 id="opening-heading" className="text-hero text-balance text-ink md:text-hero-large">
              {tLaunch('title')}
            </h1>
            <p className="max-w-sm text-body text-balance text-ink md:max-w-none md:text-h2 md:font-normal">
              {tLaunch('body')}
            </p>
            {leadForm ? (
              <a href={`#${LEAD_FORM_ANCHOR}`} className={buttonVariants({ className: 'mt-2' })}>
                {tLaunch('ownerAction')}
              </a>
            ) : null}
          </div>
          {/* The table comes up from the foot of the screen, cut by it like the sun by the horizon. */}
          <div className="relative mt-8 min-h-72 flex-1">
            <div className="absolute top-0 left-1/2 w-[165vw] max-w-7xl -translate-x-1/2 md:w-[88vw]">
              <LaunchPicture
                name="table"
                alt={tLaunch('pictures.table')}
                sizes="(min-width: 90rem) 80rem, (min-width: 48rem) 88vw, 100vw"
                first
                className="aspect-square w-full motion-safe:animate-table-rise"
              />
            </div>
          </div>
        </section>

        <GiftSection />

        <section
          aria-labelledby="restaurants-heading"
          // The picture runs to the left edge of the screen; the words end where the page does.
          className="grid grid-cols-1 md:grid-cols-[1fr_minmax(0,36rem)_minmax(0,36rem)_1fr] md:grid-rows-[auto_1fr]"
        >
          <div className="flex max-w-xl flex-col gap-3 px-screen pt-12 pb-6 md:col-start-3 md:pt-16 md:pl-12">
            <h2
              id="restaurants-heading"
              className="text-display text-balance text-ink md:text-hero"
            >
              {tLaunch('restaurants.title')}
            </h2>
            <p className="text-body text-pretty text-ink">{tLaunch('restaurants.body')}</p>
          </div>
          <div className="md:sticky md:top-0 md:col-span-2 md:col-start-1 md:row-span-2 md:row-start-1 md:self-start">
            <LaunchPicture
              name="owner"
              alt={tLaunch('pictures.owner')}
              sizes="(min-width: 48rem) 55vw, 100vw"
              className="aspect-4/3 w-full object-left md:aspect-4/5 xl:aspect-5/4 2xl:aspect-3/2"
            />
          </div>
          {leadForm ? (
            <section
              id={LEAD_FORM_ANCHOR}
              aria-labelledby="lead-form-heading"
              className="relative mx-screen -mt-10 mb-6 flex max-w-xl scroll-mt-6 flex-col gap-4 rounded-card bg-surface p-6 shadow-float md:col-start-3 md:mt-0 md:mb-16 md:ml-12 md:self-start large-text:p-4"
            >
              <h3 id="lead-form-heading" className="font-heading text-h2 text-ink">
                {t('leads.heading')}
              </h3>
              <p className="text-body text-muted">{t('leads.intro')}</p>
              <LeadFormLoader
                labelledBy="lead-form-heading"
                text={leadFormText({ contactEmail: leadForm.contactEmail })}
                consent={{
                  invite: leadForm.consent.invite.text,
                  news: leadForm.consent.news.text,
                }}
              />
            </section>
          ) : null}
        </section>

        <AboutSection />
      </main>

      <footer className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-screen py-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6">
          <p className="font-heading text-h3 text-ink">{tLaunch('signoff')}</p>
          <a
            href={ABAR_INSTAGRAM_URL}
            aria-label={t('social.instagram')}
            title={t('social.instagram')}
            className="-mr-2 inline-flex size-touch items-center justify-center rounded-pill text-muted hover:text-ink focus-visible:focus-ring"
          >
            <InstagramGlyph className="size-6" />
          </a>
        </div>
        {legalLinks ? (
          <div className="flex flex-wrap items-center justify-between gap-x-6">
            <ul className="flex flex-wrap gap-x-6">
              {[
                { href: PRIVACY_PATH, label: t('legal.privacyLink') },
                { href: TERMS_PATH, label: t('legal.termsLink') },
              ].map(({ href, label }) => (
                <li key={href}>
                  <a href={href} className={FOOTER_LINK}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
            {copyright ? (
              <p className="text-small text-muted">{t('legal.copyright', copyright)}</p>
            ) : null}
          </div>
        ) : null}
      </footer>
    </div>
  );
}

/**
 * What a guest gets, in the order it happens: the card on the table, the gift, the visit it is
 * for. The gift is the real ticket guests see (`GiftTicket`), as an example, so it is a picture
 * to screen readers. On the reward colour, which is what the gift is.
 */
function GiftSection() {
  return (
    <section
      aria-labelledby="gift-heading"
      // The ticket's notches are cut in the page's colour: here that is the reward yellow.
      className="relative isolate overflow-hidden bg-reward text-on-reward [--abar-bg:var(--abar-reward)]"
    >
      <div className="mx-auto grid w-full max-w-6xl md:grid-cols-12 md:px-screen md:py-20">
        <div className="flex flex-col gap-3 px-screen pt-12 pb-6 md:col-span-7 md:row-start-1 md:px-0 md:pt-0 md:pr-12">
          <h2 id="gift-heading" className="text-display text-balance md:text-hero">
            {tLaunch('gift.title')}
          </h2>
          <p className="text-body text-balance">{tLaunch('gift.body')}</p>
        </div>
        <div className="md:col-span-6 md:col-start-1 md:row-start-2">
          <LaunchPicture
            name="scan"
            alt={tLaunch('pictures.scan')}
            sizes="(min-width: 72rem) 36rem, (min-width: 48rem) 50vw, 100vw"
            className="aspect-3/2 w-full object-bottom md:aspect-4/3 md:rounded-card"
          />
        </div>
        <div
          role="img"
          aria-label={[
            tLaunch('gift.ticket.title'),
            tLaunch('gift.ticket.when'),
            tLaunch('gift.ticket.place'),
          ].join(', ')}
          className="relative z-10 mx-auto -mt-3 -mb-24 w-4/5 max-w-xs rotate-2 md:col-span-4 md:col-start-5 md:row-start-2 md:my-0 md:w-full md:translate-y-8 md:-rotate-3 md:self-end large-text:w-11/12"
        >
          <div aria-hidden="true">
            <GiftTicket
              label={tLaunch('gift.ticket.title')}
              restaurantName={tLaunch('gift.ticket.place')}
              logo={null}
              title={tLaunch('gift.ticket.title')}
              description={tLaunch('gift.ticket.when')}
              stub={
                <p className="text-center text-small font-semibold text-ink">
                  {tLaunch('gift.ticket.show')}
                </p>
              }
            />
          </div>
        </div>
        <div className="md:col-span-5 md:col-start-8 md:row-span-2 md:row-start-1">
          <LaunchPicture
            name="dessert"
            alt={tLaunch('pictures.dessert')}
            sizes="(min-width: 72rem) 30rem, (min-width: 48rem) 42vw, 100vw"
            className="aspect-3/2 w-full object-[50%_80%] md:aspect-auto md:h-full md:rounded-card"
          />
        </div>
      </div>
    </section>
  );
}
