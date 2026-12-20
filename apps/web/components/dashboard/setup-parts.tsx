'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { type ReactNode, useId } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { TextInput, type TextInputProps } from '@/components/ui/text-input';
import { useTypedBeforeHydration } from '@/components/ui/typed-before-hydration';

/** A text field of the setup pages. Text typed while the page was loading counts too. */
export function SetupTextField({
  onValueChange,
  ...props
}: Omit<TextInputProps, 'id' | 'onChange'> & { onValueChange: (value: string) => void }) {
  const id = useId();
  useTypedBeforeHydration(id, onValueChange);
  return (
    <TextInput
      {...props}
      id={id}
      onChange={(event) => {
        onValueChange(event.target.value);
      }}
    />
  );
}

/** The way out of a form that changes one thing of an open restaurant, saving nothing. */
export function ExitLink({ href }: { href: string }) {
  return (
    <Button asChild variant="secondary" size="sm">
      <a href={href}>{tStaff('setup.exit')}</a>
    </Button>
  );
}

/** One part of a setup step: a heading over the fields that belong together. */
export function SetupSection({
  title,
  body,
  children,
}: {
  title: string;
  body?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <Card asChild padding="none" className="flex flex-col gap-5 p-4 sm:p-6">
      <section aria-labelledby={titleId}>
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="font-heading text-h2 text-ink">
            {title}
          </h2>
          {body === undefined ? null : <p className="text-body text-pretty text-muted">{body}</p>}
        </div>
        {children}
      </section>
    </Card>
  );
}
