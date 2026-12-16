import type { ComponentPropsWithRef } from 'react';

import { cn } from '@/lib/cn';

import { buttonVariants } from './button-variants';

/**
 * Google's "G", as Google's own sign-in button draws it. Google's branding rules
 * (developers.google.com/identity/branding-guidelines) allow only the standard four-colour mark,
 * unchanged, on a light, dark or neutral fill: never one colour, never redrawn, never alone.
 */
const G = {
  red: '#EA4335', // allow-hardcoded-style: Google's logo colours, which its branding rules fix
  blue: '#4285F4', // allow-hardcoded-style: Google's logo colours, which its branding rules fix
  yellow: '#FBBC05', // allow-hardcoded-style: Google's logo colours, which its branding rules fix
  green: '#34A853', // allow-hardcoded-style: Google's logo colours, which its branding rules fix
};

export function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" className={className}>
      <path
        fill={G.red}
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill={G.blue}
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill={G.yellow}
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill={G.green}
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export type GoogleButtonProps = ComponentPropsWithRef<'a'> & {
  href: string;
  fullWidth?: boolean;
};

/**
 * "Continue with Google": a link (signing in leaves the page), drawn as the kit's secondary
 * button with Google's mark before the words. The mark keeps its size and 10 px from the
 * words, as Google's rules ask. The fill is the page's surface, which is light or dark in every
 * scheme a restaurant can save: its muted text must read on it at 4.5:1 (`pageColorIssues`).
 */
export function GoogleButton({
  fullWidth = false,
  className,
  children,
  ...props
}: GoogleButtonProps) {
  return (
    <a
      className={cn(
        buttonVariants({ variant: 'secondary', size: 'lg', fullWidth }),
        'gap-2.5',
        className,
      )}
      {...props}
    >
      <GoogleMark className="size-5 shrink-0" />
      {children}
    </a>
  );
}
