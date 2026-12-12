import { t } from '@tekmadev/abar-shared/copy';

import { cn } from '@/lib/cn';

/** Abar wordmark: the brand name in the heading face on the brand color tile. */
export function AbarMark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span
        aria-hidden="true"
        className="flex size-10 items-center justify-center rounded-logo bg-brand font-heading text-h2 text-on-brand"
      >
        {t('brand.name').charAt(0)}
      </span>
      <span className="font-heading text-h2 text-ink">{t('brand.name')}</span>
    </span>
  );
}
