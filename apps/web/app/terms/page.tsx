import { type BusinessDetailField } from '@tekmadev/abar-shared/business';
import { tLegal } from '@tekmadev/abar-shared/copy/legal';
import type { Metadata } from 'next';
import Link from 'next/link';

import { AbarLogo } from '@/components/brand/abar-logo';
import { legalPageView } from '@/lib/legal/page-view';
import { PRIVACY_PATH, TERMS_PATH } from '@/lib/routing/prelaunch';

export const metadata: Metadata = {
  title: tLegal('terms.metaTitle'),
  alternates: { canonical: TERMS_PATH },
};

function sections(details: Record<BusinessDetailField, string>) {
  return [
    { title: tLegal('terms.aboutTitle'), body: [tLegal('terms.aboutBody', details)] },
    { title: tLegal('terms.formTitle'), body: [tLegal('terms.formBody')] },
    { title: tLegal('terms.emailsTitle'), body: [tLegal('terms.emailsBody')] },
    { title: tLegal('terms.detailsTitle'), body: [tLegal('terms.detailsBody')] },
    { title: tLegal('terms.fairUseTitle'), body: [tLegal('terms.fairUseBody')] },
    { title: tLegal('terms.contentTitle'), body: [tLegal('terms.contentBody', details)] },
    { title: tLegal('terms.liabilityTitle'), body: [tLegal('terms.liabilityBody')] },
    { title: tLegal('terms.changesTitle'), body: [tLegal('terms.changesBody')] },
    { title: tLegal('terms.lawTitle'), body: [tLegal('terms.lawBody')] },
    { title: tLegal('terms.contactTitle'), body: [tLegal('terms.contactBody', details)] },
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
            <h1 className="font-heading text-h1 text-ink">{tLegal('terms.pendingTitle')}</h1>
            <p className="text-body text-muted">{tLegal('terms.pendingBody')}</p>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-3">
              <h1 className="font-heading text-h1 text-ink">{tLegal('terms.title')}</h1>
              <p className="text-small text-muted">{tLegal('terms.updated')}</p>
              <p className="text-body text-ink">{tLegal('terms.intro')}</p>
              <p className="text-body text-ink">
                <Link
                  href={PRIVACY_PATH}
                  className="font-semibold text-ink underline underline-offset-2"
                >
                  {tLegal('terms.privacyLink')}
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
