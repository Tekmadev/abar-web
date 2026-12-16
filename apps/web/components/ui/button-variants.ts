import { cva } from 'class-variance-authority';

// Kept apart from button.tsx so a screen that only needs the classes (global-error.tsx)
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
        primary: 'bg-primary text-on-primary hover:opacity-90',
        secondary: 'bg-surface text-ink ring-line-strong hover:bg-sunken',
        tertiary: 'bg-transparent text-ink hover:bg-sunken',
        destructive: 'bg-danger text-on-danger hover:opacity-90',
        /** A step forward that starts work, such as Accept on the Orders screen. */
        success: 'bg-success text-on-success hover:opacity-90',
        /** A strong step that is not the brand's, such as Mark ready on the Orders screen. */
        ink: 'bg-ink text-surface hover:opacity-90',
      },
      size: {
        sm: 'h-touch px-4 text-small',
        md: 'h-button px-6 text-body',
        lg: 'h-button-lg px-6 text-body',
      },
      fullWidth: {
        true: 'w-full',
        false: '',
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
        primary: 'bg-primary text-on-primary hover:opacity-90',
      },
    },
    defaultVariants: { variant: 'ghost' },
  },
);
