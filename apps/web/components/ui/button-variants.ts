import { cva } from 'class-variance-authority';

// Kept apart from button.tsx so a screen that only needs the classes, such as a link,
// does not load Slot or tailwind-merge.
export const buttonVariants = cva(
  [
    'relative inline-flex items-center justify-center gap-2 rounded-pill font-body font-semibold whitespace-nowrap select-none',
    'transition-[background-color,box-shadow,transform,opacity] duration-(--abar-duration-fast) ease-move',
    // A loading button is disabled but keeps full color, so it does not look unavailable.
    'active:scale-98 disabled:pointer-events-none disabled:not-aria-busy:opacity-40 aria-disabled:pointer-events-none aria-disabled:opacity-40',
    'focus-visible:focus-ring',
  ],
  {
    variants: {
      variant: {
        primary: 'bg-primary text-on-primary hover:bg-primary-hover',
        secondary: 'bg-surface text-ink ring-line-strong hover:bg-sunken',
        tertiary: 'bg-transparent text-ink hover:bg-sunken',
        destructive: 'bg-danger text-on-danger hover:bg-danger-hover',
        /** A step forward that starts work, such as Accept on the Orders screen. */
        success: 'bg-success text-on-success hover:bg-success-hover',
        /** A strong step that is not the brand's, such as Mark ready on the Orders screen. */
        ink: 'bg-ink text-surface hover:bg-ink-hover',
      },
      size: {
        // The least width keeps a short word ("Get", "Save") a pill, not a blob.
        sm: 'h-touch min-w-20 px-4 text-small',
        md: 'h-button min-w-24 px-6 text-body',
        lg: 'h-button-lg min-w-24 px-6 text-body',
      },
      fullWidth: {
        true: 'w-full',
        // In a row that is too tight it goes to the next line, or what is beside it gives way:
        // the least width would let it get narrower than its words.
        false: 'shrink-0 large-text:shrink',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md', fullWidth: false },
  },
);

export const iconButtonVariants = cva(
  [
    'inline-flex size-touch shrink-0 items-center justify-center rounded-pill',
    'transition-[background-color,transform,opacity] duration-(--abar-duration-fast) ease-move',
    'focus-visible:focus-ring active:scale-95 disabled:pointer-events-none disabled:opacity-40',
    '[&_svg]:size-6',
  ],
  {
    variants: {
      variant: {
        ghost: 'bg-transparent text-current hover:bg-sunken',
        /** A secondary action beside text, such as a bar's close button. */
        quiet: 'bg-transparent text-muted hover:bg-sunken hover:text-ink',
        surface: 'bg-surface text-ink ring-line hover:bg-sunken',
        primary: 'bg-primary text-on-primary hover:bg-primary-hover',
      },
    },
    defaultVariants: { variant: 'ghost' },
  },
);
