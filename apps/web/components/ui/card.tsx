import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentPropsWithRef } from 'react';

import { cn } from '@/lib/cn';

export const cardVariants = cva('rounded-card bg-surface text-ink', {
  variants: {
    variant: {
      /** Default: hairline outline, as `.card` on the canvas. */
      outline: 'ring-line',
      /** Floating content such as a sticky cart bar. */
      raised: 'shadow-float',
      /** Quiet grouping on a white page. */
      sunken: 'bg-sunken',
    },
    padding: {
      none: '',
      md: 'p-4',
      lg: 'p-6',
    },
    interactive: {
      true: 'transition-[background-color,transform] duration-(--abar-duration-fast) ease-move hover:bg-sunken focus-visible:focus-ring active:scale-99',
      false: '',
    },
  },
  defaultVariants: { variant: 'outline', padding: 'md', interactive: false },
});

export type CardProps = ComponentPropsWithRef<'div'> &
  VariantProps<typeof cardVariants> & {
    /** Render the child (a link or button) as the card, for whole-card targets. */
    asChild?: boolean;
  };

export function Card({
  variant,
  padding,
  interactive,
  asChild = false,
  className,
  ...props
}: CardProps) {
  const Component = asChild ? Slot.Root : 'div';
  return (
    <Component
      className={cn(cardVariants({ variant, padding, interactive }), className)}
      {...props}
    />
  );
}
