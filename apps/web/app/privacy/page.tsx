import { type BusinessDetailField } from '@tekmadev/abar-shared/business';
import { t } from '@tekmadev/abar-shared/copy';
import type { Metadata } from 'next';
import Link from 'next/link';

import { AbarLogo } from '@/components/brand/abar-logo';
import { legalPageView } from '@/lib/legal/page-view';
import { TERMS_PATH } from '@/lib/routing/prelaunch';

export const metadata: Metadata = {
  title: t('privacy.metaTitle'),
};

function sections(details: Record<BusinessDetailField, string>) {
  return [
    {
      title: t('privacy.collectTitle'),
      body: [t('privacy.collectBody'), t('privacy.collectEmailsBody')],
    },
    { title: t('privacy.consentTitle'), body: [t('privacy.consentBody')] },
    { title: t('privacy.useTitle'), body: [t('privacy.useBody'), t('privacy.useLimitsBody')] },
    {
      title: t('privacy.providersTitle'),
      body: [t('privacy.providersBody'), t('privacy.shareBody', details)],
    },
    {
      title: t('privacy.visitsTitle'),
      body: [t('privacy.visitsBody'), t('privacy.visitsControlBody')],
    },
    {
      title: t('privacy.securityTitle'),
      body: [t('privacy.securityBody', details), t('privacy.incidentBody')],
    },
    {
      title: t('privacy.keepTitle'),
      body: [t('privacy.keepBody'), t('privacy.keepWithdrawnBody')],
    },
    {
      title: t('privacy.rightsTitle'),
      body: [t('privacy.rightsBody', details), t('privacy.rightsNewsBody', details)],
    },
    { title: t('privacy.changesTitle'), body: [t('privacy.changesBody')] },
    {
      title: t('privacy.contactTitle'),
      body: [t('privacy.contactBody', details), t('privacy.complaintsBody')],
    },
  ];
}

/**
 * The privacy notice, open before launch (lib/routing/prelaunch.ts) because the restaurant
 * pre-sign-up form links to it. The public site publishes it only while the form is switched
 * on (lib/legal/page-view.ts). Static: business details come from the shared package.
 */
export default function PrivacyPage() {
  const notice = legalPageView();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto w-full max-w-2xl px-screen pt-8">
        <Link href="/" className="inline-block rounded-card focus-visible:focus-ring">
          <AbarLogo />
        </Link>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-screen py-10">
        {notice.kind === 'pending' ? (
          <div className="flex flex-col gap-3">
            <h1 className="font-heading text-h1 text-ink">{t('privacy.pendingTitle')}</h1>
            <p className="text-body text-muted">{t('privacy.pendingBody')}</p>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              <h1 className="font-heading text-h1 text-ink">{t('privacy.title')}</h1>
              <p className="text-small text-muted">{t('privacy.updated')}</p>
              <p className="text-body text-ink">{t('privacy.intro', notice.details)}</p>
              <p className="text-body text-ink">{t('privacy.audience')}</p>
              <p className="text-body text-ink">
                <Link
                  href={TERMS_PATH}
                  className="font-semibold text-ink underline underline-offset-2"
                >
                  {t('privacy.termsLink')}
                </Link>
              </p>
            </div>
            {sections(notice.details).map(({ title, body }) => (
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
