'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { type ReactNode, type Ref } from 'react';

import { AbarLogo } from '@/components/brand/abar-logo';
import { Stepper } from '@/components/ui/stepper';
import { cn } from '@/lib/cn';
import { SETUP_STEPS, type SetupStep } from '@/lib/dashboard/setup-flow';

export interface SetupFrameProps {
  step: SetupStep;
  title: string;
  /** The way out, which saves first where there is something to save. */
  exit: ReactNode;
  /** Takes the focus when a step opens, so a screen reader starts at its top. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** Room for something next to the form, such as the phone with the colors. */
  wide?: boolean;
  children: ReactNode;
}

/**
 * A step of setting up a restaurant (C1). No menu at the side: until the restaurant is set up
 * there is one thing to do here, and one way out.
 */
export function SetupFrame({
  step,
  title,
  exit,
  titleRef,
  wide = false,
  children,
}: SetupFrameProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-screen py-3">
          <AbarLogo size="sm" priority />
          {exit}
        </div>
      </header>
      <main
        id="main"
        className={cn(
          'mx-auto flex w-full flex-1 flex-col gap-7 px-screen pt-6 pb-10 lg:pt-8',
          wide ? 'max-w-5xl' : 'max-w-2xl',
        )}
      >
        <div className="flex flex-col gap-6">
          <Stepper
            label={tStaff('setup.steps.label')}
            steps={SETUP_STEPS.map((each) => tStaff(`setup.steps.${each}`))}
            current={SETUP_STEPS.indexOf(step)}
            className="max-w-2xl"
          />
          <h1
            ref={titleRef}
            tabIndex={-1}
            className="font-heading text-h1 text-balance text-ink focus-visible:outline-none"
          >
            {title}
          </h1>
        </div>
        {children}
      </main>
    </div>
  );
}
