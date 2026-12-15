import { t } from '@tekmadev/abar-shared/copy';
import { ABAR_INSTAGRAM_URL } from '@tekmadev/abar-shared/rules';

import { AbarLogo } from '@/components/brand/abar-logo';
import { TableSunArt } from '@/components/brand/table-sun-art';
import { InstagramGlyph } from '@/components/launch/instagram-glyph';
import { WhyAbarForGuests, WhyAbarForRestaurants } from '@/components/launch/why-abar';
import { LeadFormLoader } from '@/components/leads/lead-form-loader';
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
 * Order: the hero, why Abar for restaurants (the page's first readers), the lead form when it
 * is on, then why Abar for guests (components/launch/why-abar.tsx).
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
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 -right-32 -z-10 size-96 rounded-full bg-brand-soft opacity-80 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-48 -left-40 -z-10 size-96 rounded-full bg-brand-soft opacity-60 blur-3xl"
      />

      <header className="mx-auto w-full max-w-5xl px-screen pt-8">
        <AbarLogo size="lg" priority />
      </header>

      <main
        id="main"
        className="mx-auto grid w-full max-w-5xl flex-1 content-center items-center gap-10 px-screen py-10 md:grid-cols-2 md:gap-16"
      >
        <TableSunArt className="mx-auto w-3/5 max-w-xs md:order-2 md:w-full md:max-w-sm" />
        <div className="flex flex-col gap-5 md:order-1">
          <p className="w-fit rounded-pill bg-surface px-3 py-1 text-small font-semibold text-brand ring-line">
            {t('launch.badge')}
          </p>
          <h1 className="font-heading text-display text-ink">{t('launch.title')}</h1>
          <p className="text-body text-ink">{t('launch.body')}</p>
          <p className="font-heading text-h3 text-brand">{t('launch.signoff')}</p>
        </div>
        <WhyAbarForRestaurants className="md:order-3 md:col-span-2" />
        {leadForm ? (
          <section
            id={LEAD_FORM_ANCHOR}
            aria-labelledby="lead-form-heading"
            className="mx-auto flex w-full max-w-xl flex-col gap-5 rounded-card bg-surface p-6 ring-line md:order-4 md:col-span-2"
          >
            <h2 id="lead-form-heading" className="font-heading text-h2 text-ink">
              {t('leads.heading')}
            </h2>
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
        <WhyAbarForGuests className="md:order-5 md:col-span-2" />
      </main>

      <footer className="mx-auto flex w-full max-w-5xl flex-col gap-2 px-screen pb-8">
        <a
          href={ABAR_INSTAGRAM_URL}
          aria-label={t('social.instagram')}
          title={t('social.instagram')}
          className="-ml-3 inline-flex size-touch items-center justify-center self-start rounded-pill text-muted hover:text-ink focus-visible:focus-ring"
        >
          <InstagramGlyph className="size-6" />
        </a>
        {legalLinks ? (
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
        ) : null}
        {legalLinks && copyright ? (
          <p className="text-small text-muted">{t('legal.copyright', copyright)}</p>
        ) : null}
      </footer>
    </div>
  );
}
