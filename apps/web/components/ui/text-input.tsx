'use client';

import { t } from '@tekmadev/abar-shared/copy';

import { cn } from '@/lib/cn';

import { controlClasses, fieldClasses } from './field-base';
import { TextInputBase, type TextInputBaseProps } from './text-input-base';

export type TextInputProps = Omit<
  TextInputBaseProps,
  'optionalText' | 'className' | 'inputClassName'
> & {
  /** Marks the label "(Optional)". */
  optional?: boolean;
  /** Classes for the outer field wrapper, merged with the defaults. */
  className?: string;
  /** Classes for the input, merged with the defaults. */
  inputClassName?: string;
};

export function TextInput({ optional, className, inputClassName, ...props }: TextInputProps) {
  return (
    <TextInputBase
      {...props}
      optionalText={optional ? t('common.optional') : undefined}
      className={cn(fieldClasses, className)}
      inputClassName={cn(controlClasses, inputClassName)}
    />
  );
}
