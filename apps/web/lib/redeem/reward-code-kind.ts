import { CODE_ALPHABET } from '@tekmadev/abar-shared/constants';

import type { CodeKind } from '@/components/ui/code-input';

const NOT_IN_CODES = new RegExp(`[^${CODE_ALPHABET}]`, 'g');

/**
 * A guest's reward code in `CodeInput`: capitals and digits from the code alphabet, typed in any
 * case, with or without the dash it is shown with. A character codes never use is left out, and
 * the field says so, since it was misread.
 */
export const REWARD_CODE_KIND: CodeKind = {
  clean: (typed) => typed.toUpperCase().replace(NOT_IN_CODES, ''),
  inputMode: 'text',
  autoComplete: 'off',
  autoCapitalize: 'characters',
  mono: true,
};
