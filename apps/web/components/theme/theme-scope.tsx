import {
  type DemoThemeId,
  type PageColors,
  restaurantPageColors,
  type ThemeColors,
} from '@tekmadev/abar-shared/theme';
import { pageToCssVariables, themeToCssVariables } from '@tekmadev/abar-shared/tokens';
import type { CSSProperties, ReactNode } from 'react';

import { PortalHost } from '@/components/ui/portal-host';
import { cn } from '@/lib/cn';

type ThemeScopeProps = {
  children: ReactNode;
  className?: string;
} & (
  | {
      /** One of the built-in demo themes, styled by tokens.css (with its page, if it has one). */
      themeId: DemoThemeId;
      theme?: never;
      page?: never;
    }
  | {
      /** A restaurant's own theme, already checked for contrast by the theme engine. */
      theme: ThemeColors;
      /** The restaurant's page colors (`page_theme`). Null or missing: Abar's light page. */
      page?: PageColors | null;
      themeId?: never;
    }
);

/**
 * Applies a restaurant theme to everything inside it: the five theme colors and, when the
 * restaurant has page colors, its whole page (canvas, cards, text, lines, chips) with the status
 * colors that read on it. Layout and type never change. A page that fails the contrast checks
 * with this theme's primary is left out, so the page falls back to Abar's light page. Text
 * inside takes the scope's own `ink`, since body text outside it keeps Abar's. Sheets and
 * modals opened inside open at the end of the scope (`PortalHost`), so they keep its colors.
 */
export function ThemeScope({ children, className, ...props }: ThemeScopeProps) {
  if (props.theme) {
    // Always the whole page, so a scope inside another restaurant's page keeps its own.
    const colors = restaurantPageColors(props.theme, props.page);
    const style: CSSProperties = {
      ...themeToCssVariables(colors),
      ...pageToCssVariables(colors),
      colorScheme: colors.scheme,
    };
    return (
      <div className={cn('text-ink', className)} style={style}>
        <PortalHost>{children}</PortalHost>
      </div>
    );
  }
  return (
    <div className={cn('text-ink', className)} data-abar-theme={props.themeId}>
      <PortalHost>{children}</PortalHost>
    </div>
  );
}
