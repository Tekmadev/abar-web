// ESLint flat config for the Next.js app: the strict base plus Next.js,
// React Hooks and accessibility rules.
import nextVitals from 'eslint-config-next/core-web-vitals';
import { defineConfig } from 'eslint/config';

import { createBaseConfig } from './base.js';

/**
 * @param {{ tsconfigRootDir: string, ignores?: string[] }} options
 */
export function createNextConfig({ tsconfigRootDir, ignores = [] }) {
  return defineConfig(
    nextVitals,
    createBaseConfig({ tsconfigRootDir, ignores: ['next-env.d.ts', ...ignores] }),
    {
      rules: {
        // Accessibility is a release blocker for Abar (brief section 5.9).
        'jsx-a11y/alt-text': 'error',
        'jsx-a11y/anchor-is-valid': 'error',
        'jsx-a11y/aria-props': 'error',
        'jsx-a11y/aria-role': 'error',
        'jsx-a11y/click-events-have-key-events': 'error',
        'jsx-a11y/label-has-associated-control': 'error',
        'jsx-a11y/no-autofocus': 'error',
        'jsx-a11y/no-noninteractive-element-interactions': 'error',
        'jsx-a11y/no-static-element-interactions': 'error',
        'react/jsx-no-target-blank': 'error',
        // Next.js page and layout props are async and typed by Next itself.
        '@typescript-eslint/require-await': 'off',
      },
    },
  );
}
