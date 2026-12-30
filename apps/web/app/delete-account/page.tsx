import { completeBusinessDetails } from '@tekmadev/abar-shared/business';
import { DELETE_ACCOUNT_PATH } from '@tekmadev/abar-shared/constants';
import { tAccountDeletion } from '@tekmadev/abar-shared/copy/account-deletion';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DeleteAccount } from '@/components/account/delete-account';
import { AbarLogo } from '@/components/brand/abar-logo';
import { Card } from '@/components/ui/card';
import { textButtonVariants } from '@/components/ui/text-button';
import { withLinks } from '@/lib/linked-text';

export const metadata: Metadata = {
  title: tAccountDeletion('metaTitle'),
  // Whoever looks for how to delete their account should find it. The sitemap names it from launch.
  alternates: { canonical: DELETE_ACCOUNT_PATH },
};

/**
 * Deleting an Abar account without the app (`DELETE_ACCOUNT_PATH`), the address Google Play asks
 * for in the store listing. It says what goes and what stays before anything is typed. It waits
 * behind the opening-soon page until launch (docs/RUNBOOK.md, "Deleting an account").
 */
export default function DeleteAccountPage() {
  const details = completeBusinessDetails();
  if (details === undefined) notFound();
  const email = details.contactEmail;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto w-full max-w-4xl px-screen pt-8">
        <AbarLogo />
      </header>
      <DeleteAccount
        words={{
          title: tAccountDeletion('title'),
          body: tAccountDeletion('body'),
          signInAgain: tAccountDeletion('signInAgain'),
        }}
        email={email}
        facts={<Facts />}
        help={
          <p className="text-small wrap-anywhere text-muted">
            {withLinks((marks) => tAccountDeletion('help', marks), {
              email: { text: email, href: `mailto:${email}` },
            }).map(({ text, href }) =>
              href === undefined ? (
                text
              ) : (
                <a key={href} href={href} className={textButtonVariants()}>
                  {text}
                </a>
              ),
            )}
          </p>
        }
      />
    </div>
  );
}

/** What goes and what stays, as `delete_my_account` does it. */
function Facts() {
  return (
    <Card padding="lg" className="flex flex-col gap-6">
      <FactList
        title={tAccountDeletion('goes.title')}
        facts={[
          tAccountDeletion('goes.you'),
          tAccountDeletion('goes.rewards'),
          tAccountDeletion('goes.words'),
          tAccountDeletion('goes.choices'),
        ]}
      />
      <FactList
        title={tAccountDeletion('stays.title')}
        facts={[tAccountDeletion('stays.orders'), tAccountDeletion('stays.stars')]}
      />
    </Card>
  );
}

function FactList({ title, facts }: { title: string; facts: string[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-heading text-h3 text-ink">{title}</h2>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-body text-ink marker:text-muted">
        {facts.map((fact) => (
          <li key={fact} className="text-pretty">
            {fact}
          </li>
        ))}
      </ul>
    </section>
  );
}
