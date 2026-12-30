import { type BusinessDetailField } from '@tekmadev/abar-shared/business';
import { tLegal } from '@tekmadev/abar-shared/copy/legal';
import type { Metadata } from 'next';
import Link from 'next/link';

import { AbarLogo } from '@/components/brand/abar-logo';
import { legalPageView } from '@/lib/legal/page-view';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/routing/prelaunch';

export const metadata: Metadata = {
  title: tLegal('privacy.metaTitle'),
  alternates: { canonical: PRIVACY_PATH },
};

function sections(details: Record<BusinessDetailField, string>) {
  return [
    {
      title: tLegal('privacy.collectTitle'),
      body: [tLegal('privacy.collectBody'), tLegal('privacy.collectEmailsBody')],
    },
    { title: tLegal('privacy.consentTitle'), body: [tLegal('privacy.consentBody')] },
    {
      title: tLegal('privacy.useTitle'),
      body: [tLegal('privacy.useBody'), tLegal('privacy.useLimitsBody')],
    },
    {
      title: tLegal('privacy.providersTitle'),
      body: [tLegal('privacy.providersBody'), tLegal('privacy.shareBody', details)],
    },
    {
      title: tLegal('privacy.visitsTitle'),
      body: [tLegal('privacy.visitsBody'), tLegal('privacy.visitsControlBody')],
    },
    {
      title: tLegal('privacy.securityTitle'),
      body: [tLegal('privacy.securityBody', details), tLegal('privacy.incidentBody')],
    },
    {
      title: tLegal('privacy.keepTitle'),
      body: [tLegal('privacy.keepBody'), tLegal('privacy.keepWithdrawnBody')],
    },
    {
      title: tLegal('privacy.rightsTitle'),
      body: [tLegal('privacy.rightsBody', details), tLegal('privacy.rightsNewsBody', details)],
    },
    { title: tLegal('privacy.changesTitle'), body: [tLegal('privacy.changesBody')] },
    {
      title: tLegal('privacy.contactTitle'),
      body: [tLegal('privacy.contactBody', details), tLegal('privacy.complaintsBody')],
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
            <h1 className="font-heading text-h1 text-ink">{tLegal('privacy.pendingTitle')}</h1>
            <p className="text-body text-muted">{tLegal('privacy.pendingBody')}</p>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              <h1 className="font-heading text-h1 text-ink">{tLegal('privacy.title')}</h1>
              <p className="text-small text-muted">{tLegal('privacy.updated')}</p>
              <p className="text-body text-ink">{tLegal('privacy.intro', notice.details)}</p>
              <p className="text-body text-ink">{tLegal('privacy.audience')}</p>
              <p className="text-body text-ink">
                <Link
                  href={TERMS_PATH}
                  className="font-semibold text-ink underline underline-offset-2"
                >
                  {tLegal('privacy.termsLink')}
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
