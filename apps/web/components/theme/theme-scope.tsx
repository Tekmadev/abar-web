import type { DemoThemeId, ThemeColors } from '@tekmadev/abar-shared/theme';
import { themeToCssVariables } from '@tekmadev/abar-shared/tokens';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

type ThemeScopeProps = {
  children: ReactNode;
  className?: string;
} & (
  | {
      /** One of the built-in demo themes, styled by tokens.css. */
      themeId: DemoThemeId;
      theme?: never;
    }
  | {
      /** A restaurant's own theme, already checked for contrast by the theme engine. */
      theme: ThemeColors;
      themeId?: never;
    }
);

/**
 * Applies a restaurant theme to everything inside it. Only the five theme colors change:
 * layout, type and the fixed colors never do (build plan section 8).
 */
export function ThemeScope({ children, className, ...props }: ThemeScopeProps) {
  if (props.theme) {
    return (
      <div className={className} style={themeToCssVariables(props.theme)}>
        {children}
      </div>
    );
  }
  return (
    <div className={cn(className)} data-abar-theme={props.themeId}>
      {children}
    </div>
  );
}
