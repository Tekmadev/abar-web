'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { type ReactNode, type Ref } from 'react';

import { AbarLogo } from '@/components/brand/abar-logo';
import { BrandLoader } from '@/components/brand/brand-loader';
import { Stepper } from '@/components/ui/stepper';
import { cn } from '@/lib/cn';
import { SETUP_STEPS, type SetupStep } from '@/lib/dashboard/setup-flow';

export interface SetupFrameProps {
  /** Null leaves the steps out: the restaurant is open, and one thing is being changed. */
  step: SetupStep | null;
  /** Earlier steps that still wait for something. */
  later?: readonly SetupStep[];
  title: string;
  /** A line or two right under the title: what this step is for. */
  intro?: string;
  /** The way out, which saves first where there is something to save. */
  exit: ReactNode;
  /** Takes the focus when a step opens, so a screen reader starts at its top. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** Room for something next to the form, such as the phone with the colors. */
  wide?: boolean;
  /** A picture over the title, and beside it all on a wide screen. */
  art?: ReactNode;
  children: ReactNode;
}

/**
 * A step of setting up a restaurant (C1). No menu at the side: until the restaurant is set up
 * there is one thing to do here, and one way out.
 */
export function SetupFrame({
  step,
  later = [],
  title,
  intro,
  exit,
  titleRef,
  wide = false,
  art,
  children,
}: SetupFrameProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <SetupHeader>{exit}</SetupHeader>
      <main
        id="main"
        className={cn(
          'mx-auto flex w-full flex-1 flex-col gap-7 px-screen pt-6 pb-10 lg:pt-8',
          wide ? 'max-w-5xl' : 'max-w-2xl',
          art !== undefined &&
            'lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:grid-rows-[auto_1fr] lg:content-start lg:gap-x-16 lg:pt-16',
        )}
      >
        {art === undefined ? null : (
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">{art}</div>
        )}
        <div className="flex flex-col gap-6">
          {step === null ? null : (
            <Stepper
              label={tStaff('setup.steps.label')}
              steps={SETUP_STEPS.map((each) => tStaff(`setup.steps.${each}`))}
              current={SETUP_STEPS.indexOf(step)}
              later={later.map((each) => SETUP_STEPS.indexOf(each))}
              className="max-w-2xl"
            />
          )}
          <div className="flex flex-col gap-2">
            <h1
              ref={titleRef}
              tabIndex={-1}
              className="font-heading text-h1 text-balance text-ink focus-visible:outline-none"
            >
              {title}
            </h1>
            {intro === undefined ? null : (
              <p className="max-w-xl text-body text-pretty text-muted">{intro}</p>
            )}
          </div>
        </div>
        {children}
      </main>
    </div>
  );
}

/** A step on its way: the bar at the top stays, so the steps read as one page. */
export function SetupLoading() {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <SetupHeader />
      <main id="main" className="flex flex-1 items-center justify-center">
        <BrandLoader size="lg" />
      </main>
    </div>
  );
}

function SetupHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex min-h-18 w-full max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-screen py-3">
        <AbarLogo size="sm" priority />
        {children}
      </div>
    </header>
  );
}
