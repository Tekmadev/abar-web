'use client';

import { MAX_CANCEL_REASON_LENGTH } from '@tekmadev/abar-shared/constants';
import { t } from '@tekmadev/abar-shared/copy';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { PlacedOrder } from '@tekmadev/abar-shared/schemas';
import { type SubmitEvent, useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import { ChoiceRow } from '@/components/ui/choice-row';
import { Modal } from '@/components/ui/modal';
import { TextInput } from '@/components/ui/text-input';

/** The reasons offered first; the guest reads the words on their phone. */
export const CANCEL_REASONS = ['soldOut', 'closing', 'guestLeft', 'duplicate'] as const;
export type CancelReasonKey = (typeof CANCEL_REASONS)[number] | 'other';

export interface CancelOrderModalProps {
  /** The order to cancel; null while closed. */
  order: PlacedOrder | null;
  busy: boolean;
  onClose: () => void;
  /** `key` for analytics (never the typed words), `reason` for the guest. */
  onConfirm: (order: PlacedOrder, reason: string, key: CancelReasonKey) => void;
}

/**
 * Cancelling an order needs a reason, which the guest sees on their order page. One tap on a
 * common reason, or "Another reason" and a few words.
 */
export function CancelOrderModal({ order, busy, onClose, onConfirm }: CancelOrderModalProps) {
  const [key, setKey] = useState<CancelReasonKey>('soldOut');
  const [other, setOther] = useState('');
  const [error, setError] = useState<string | undefined>();
  const name = useId();

  const reset = () => {
    setKey('soldOut');
    setOther('');
    setError(undefined);
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (order === null) return;
    const reason = key === 'other' ? other.trim() : tStaff(`ordersScreen.cancel.reasons.${key}`);
    if (reason === '') {
      setError(t('errors.required'));
      return;
    }
    onConfirm(order, reason, key);
  };

  return (
    <Modal
      open={order !== null}
      onOpenChange={(open) => {
        if (!open && !busy) {
          reset();
          onClose();
        }
      }}
      title={
        order === null ? '' : tStaff('ordersScreen.cancel.title', { number: order.daily_number })
      }
      description={tStaff('ordersScreen.cancel.body')}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <fieldset className="flex flex-col">
          <legend className="mb-1 text-small font-semibold text-ink">
            {tStaff('ordersScreen.cancel.reasonsLabel')}
          </legend>
          {CANCEL_REASONS.map((reason, index) => (
            <ChoiceRow
              key={reason}
              type="radio"
              name={name}
              label={tStaff(`ordersScreen.cancel.reasons.${reason}`)}
              checked={key === reason}
              divider={index > 0}
              onCheckedChange={() => {
                setKey(reason);
                setError(undefined);
              }}
            />
          ))}
          <ChoiceRow
            type="radio"
            name={name}
            label={tStaff('ordersScreen.cancel.otherReason')}
            checked={key === 'other'}
            divider
            onCheckedChange={() => {
              setKey('other');
            }}
          />
        </fieldset>
        {key === 'other' ? (
          <TextInput
            label={tStaff('ordersScreen.cancel.otherReasonLabel')}
            value={other}
            maxLength={MAX_CANCEL_REASON_LENGTH}
            error={error}
            onChange={(event) => {
              setOther(event.target.value);
              setError(undefined);
            }}
          />
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              reset();
              onClose();
            }}
          >
            {tStaff('ordersScreen.cancel.keep')}
          </Button>
          <Button type="submit" variant="destructive" loading={busy} disabled={busy}>
            {tStaff('ordersScreen.cancel.confirm')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
