import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentPropsWithRef, ReactNode } from 'react';

import { cn } from '@/lib/cn';

export const tagVariants = cva(
  'inline-flex h-6 shrink-0 items-center gap-1 rounded-pill px-2.5 text-caption font-semibold whitespace-nowrap [&_svg]:size-3.5',
  {
    variants: {
      variant: {
        neutral: 'bg-sunken text-ink',
        /** Diet labels the owner confirmed (vegan, gluten-free...). */
        diet: 'bg-success-soft text-success',
        /** Deals and rewards. */
        deal: 'bg-reward text-on-reward',
        /** Allergen info not confirmed: "Ask staff". */
        ask: 'bg-reward-soft text-ink ring-reward',
        primary: 'bg-primary-soft text-ink',
        /** Under way, waiting on someone: an order being prepared. */
        pending: 'bg-reward-soft text-ink',
        success: 'bg-success-soft text-success',
        danger: 'bg-danger-soft text-danger',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
);

export type TagProps = ComponentPropsWithRef<'span'> &
  VariantProps<typeof tagVariants> & {
    /** Status tags pair an icon with the label: color is never the only signal. */
    icon?: ReactNode;
  };

export function Tag({ variant, icon, className, children, ...props }: TagProps) {
  return (
    <span className={cn(tagVariants({ variant }), className)} {...props}>
      {icon ? <span aria-hidden="true">{icon}</span> : null}
      {children}
    </span>
  );
}
