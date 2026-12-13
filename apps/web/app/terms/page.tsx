import { type BusinessDetailField } from '@tekmadev/abar-shared/business';
import { t } from '@tekmadev/abar-shared/copy';
import type { Metadata } from 'next';
import Link from 'next/link';

import { AbarLogo } from '@/components/brand/abar-logo';
import { legalPageView } from '@/lib/legal/page-view';
import { PRIVACY_PATH } from '@/lib/routing/prelaunch';

export const metadata: Metadata = {
  title: t('terms.metaTitle'),
};

function sections(details: Record<BusinessDetailField, string>) {
  return [
    { title: t('terms.aboutTitle'), body: [t('terms.aboutBody', details)] },
    { title: t('terms.formTitle'), body: [t('terms.formBody')] },
    { title: t('terms.emailsTitle'), body: [t('terms.emailsBody')] },
    { title: t('terms.detailsTitle'), body: [t('terms.detailsBody')] },
    { title: t('terms.fairUseTitle'), body: [t('terms.fairUseBody')] },
    { title: t('terms.contentTitle'), body: [t('terms.contentBody', details)] },
    { title: t('terms.liabilityTitle'), body: [t('terms.liabilityBody')] },
    { title: t('terms.changesTitle'), body: [t('terms.changesBody')] },
    { title: t('terms.lawTitle'), body: [t('terms.lawBody')] },
    { title: t('terms.contactTitle'), body: [t('terms.contactBody', details)] },
  ];
}

/**
 * The terms of use for abar.food before launch and the restaurant pre-sign-up form, open
 * before launch (lib/routing/prelaunch.ts) because the form links to them. The public site
 * publishes them only while the form is switched on (lib/legal/page-view.ts). Static: business
 * details come from the shared package. Their version is `LEGAL_VERSIONS.terms` (shared
 * `legal.ts`), which changes with the text and its "Last updated" date.
 */
export default function TermsPage() {
  const terms = legalPageView();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto w-full max-w-2xl px-screen pt-8">
        <Link href="/" className="inline-block rounded-card focus-visible:focus-ring">
          <AbarLogo />
        </Link>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-screen py-10">
        {terms.kind === 'pending' ? (
          <div className="flex flex-col gap-3">
            <h1 className="font-heading text-h1 text-ink">{t('terms.pendingTitle')}</h1>
            <p className="text-body text-muted">{t('terms.pendingBody')}</p>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              <h1 className="font-heading text-h1 text-ink">{t('terms.title')}</h1>
              <p className="text-small text-muted">{t('terms.updated')}</p>
              <p className="text-body text-ink">{t('terms.intro')}</p>
              <p className="text-body text-ink">
                <Link
                  href={PRIVACY_PATH}
                  className="font-semibold text-ink underline underline-offset-2"
                >
                  {t('terms.privacyLink')}
                </Link>
              </p>
            </div>
            {sections(terms.details).map(({ title, body }) => (
              <section key={title} className="flex flex-col gap-2">
                <h2 className="font-heading text-h3 text-ink">{title}</h2>
                {body.map((paragraph) => (
                  <p key={paragraph} className="text-body text-ink">
                    {paragraph}
                  </p>
                ))}
              </section>
            ))}
          </>
        )}
      </main>
    </div>
  );
}
