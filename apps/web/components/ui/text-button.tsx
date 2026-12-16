import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentPropsWithRef } from 'react';

import { cn } from '@/lib/cn';

/**
 * An action set as words: "Not you? Sign out", "Send a new code", "Change number". Underlined
 * and bold, so it reads as something to press, without a button's box. `inline` sits in a
 * sentence (WCAG 2.5.8 lets inline targets be the line's height); `touch` stands alone, starts
 * flush with the text above it and is still 44 px tall. No hooks: server pages use it too.
 */
export const textButtonVariants = cva(
  [
    'rounded-checkbox font-semibold text-ink underline underline-offset-2',
    'hover:decoration-2 focus-visible:focus-ring disabled:pointer-events-none disabled:opacity-40',
  ],
  {
    variants: {
      size: {
        inline: '',
        touch: 'inline-flex min-h-touch items-center text-small',
      },
    },
    defaultVariants: { size: 'inline' },
  },
);

export type TextButtonProps = ComponentPropsWithRef<'button'> &
  VariantProps<typeof textButtonVariants>;

export function TextButton({ size, className, type, ...props }: TextButtonProps) {
  return (
    <button
      type={type ?? 'button'}
      className={cn(textButtonVariants({ size }), className)}
      {...props}
    />
  );
}
