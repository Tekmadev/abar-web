import { t } from '@tekmadev/abar-shared/copy';
import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';

import { FieldBase, fieldClasses } from './field-base';

export { controlClasses, describedBy, fieldIds } from './field-base';

export interface FieldProps {
  /** Visible label. Every control needs one (brief section 5.9). */
  label: string;
  /** The id of the control the label points at. */
  htmlFor: string;
  hint?: string;
  /** Error text. Shown with an icon, never by color alone. */
  error?: string;
  optional?: boolean;
  /** Keep the label for screen readers only (search fields). */
  hideLabel?: boolean;
  className?: string;
  children: ReactNode;
}

/** Label, control, hint and error laid out the way every Abar form field is. */
export function Field({ optional, className, ...props }: FieldProps) {
  return (
    <FieldBase
      {...props}
      optionalText={optional ? t('common.optional') : undefined}
      className={cn(fieldClasses, className)}
    />
  );
}
