'use client';

import { t } from '@tekmadev/abar-shared/copy';

import { cn } from '@/lib/cn';

import { fieldClasses } from './field-base';
import { PhoneInputBase, type PhoneInputBaseProps } from './phone-input-base';

export type PhoneInputProps = Omit<
  PhoneInputBaseProps,
  'label' | 'prefixText' | 'optionalText' | 'className'
> & {
  label?: string;
  /** Marks the label "(Optional)". */
  optional?: boolean;
  /** Classes for the outer field wrapper, merged with the defaults. */
  className?: string;
};

/** Canadian mobile number with a fixed +1 prefix, formatted as it is typed. */
export function PhoneInput({
  label = t('fields.mobileNumber'),
  optional,
  className,
  ...props
}: PhoneInputProps) {
  return (
    <PhoneInputBase
      {...props}
      label={label}
      prefixText={t('fields.countryCodeCanada')}
      optionalText={optional ? t('common.optional') : undefined}
      className={cn(fieldClasses, className)}
    />
  );
}
