'use client';

import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { Check, Copy } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { TableSunArt } from '@/components/brand/table-sun-art';
import { Button } from '@/components/ui/button';
import { textButtonVariants } from '@/components/ui/text-button';

import { SetupFrame } from './setup-frame';

/** "You're live" (C1): guests can come in. What is left is getting them the codes or the link. */
export function SetupLive({
  name,
  link,
  hrefs,
}: {
  name: string;
  /** The restaurant's own address, to give to guests. */
  link: string;
  hrefs: { codes: string; guest: string; rewards: string; exit: string };
}) {
  const [copied, setCopied] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const linkId = useId();

  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // The browser said no. The link is there to select.
    }
  };

  return (
    <SetupFrame
      wide
      step={null}
      title={tStaff('setup.live.title', { restaurant: name })}
      intro={tStaff('setup.live.body')}
      titleRef={titleRef}
      art={<TableSunArt className="w-44 sm:w-56 lg:w-80" />}
      exit={
        <Button asChild variant="secondary" size="sm">
          <a href={hrefs.exit}>{tStaff('setup.live.dashboard')}</a>
        </Button>
      }
    >
      <div className="flex max-w-xl flex-col items-start gap-7">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Button asChild>
            <a href={hrefs.codes}>{tStaff('setup.live.print')}</a>
          </Button>
          <a
            href={hrefs.guest}
            target="_blank"
            rel="noreferrer"
            className={textButtonVariants({ size: 'touch' })}
          >
            {tStaff('setup.live.see')}
            <span className="sr-only"> ({t('a11y.newTab')})</span>
          </a>
        </div>
        <div className="flex w-full flex-col gap-1.5">
          <p id={linkId} className="text-small font-semibold text-ink">
            {tStaff('setup.live.link')}
          </p>
          <div className="flex items-center gap-3 rounded-input bg-surface py-1.5 pr-1.5 pl-4 ring-control">
            <span
              aria-labelledby={linkId}
              role="group"
              className="min-w-0 flex-1 text-body wrap-anywhere text-ink select-all"
            >
              {link.replace(/^https:\/\//, '')}
            </span>
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              leadingIcon={copied ? <Check className="size-5" /> : <Copy className="size-5" />}
              onClick={() => void copy()}
            >
              {tStaff(copied ? 'setup.live.copied' : 'setup.live.copy')}
            </Button>
          </div>
          <p role="status" className="sr-only">
            {copied ? tStaff('setup.live.copied') : ''}
          </p>
        </div>
        <div className="flex flex-col items-start">
          <p className="text-body text-pretty text-muted">{tStaff('setup.live.rewards')}</p>
          <a href={hrefs.rewards} className={textButtonVariants({ size: 'touch' })}>
            {tStaff('setup.live.addReward')}
          </a>
        </div>
      </div>
    </SetupFrame>
  );
}
