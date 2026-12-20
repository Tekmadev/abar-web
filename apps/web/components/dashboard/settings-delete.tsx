'use client';

import { MAX_RESTAURANT_NAME_LENGTH } from '@tekmadev/abar-shared/constants';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { ManagedRestaurant, SettingsPage } from '@tekmadev/abar-shared/schemas';
import { useRouter } from 'next/navigation';
import { startTransition, type SubmitEvent, useId, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { TextInput } from '@/components/ui/text-input';
import { track } from '@/lib/analytics/client';
import { deleteRestaurantAction } from '@/lib/dashboard/settings-actions';
import {
  isItsName,
  lossLine,
  settingsAnswer,
  type SettingsProblem,
  settingsProblem,
} from '@/lib/dashboard/settings-flow';

/**
 * Deletes the restaurant once its name is typed, and leaves for the dashboard: another restaurant
 * of theirs, or the way to set one up.
 */
export function DeleteRestaurantModal({
  open,
  restaurant,
  settings,
  dashboard,
  onClose,
}: {
  open: boolean;
  restaurant: ManagedRestaurant;
  settings: SettingsPage;
  dashboard: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const formId = useId();
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<SettingsProblem | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const loss = lossLine(settings);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!isItsName(typed, restaurant.name)) {
      setProblem('wrong_name');
      nameRef.current?.focus();
      return;
    }
    setProblem(null);
    setBusy(true);
    const result = await settingsAnswer(deleteRestaurantAction(restaurant.id, typed));
    if (!result.ok) {
      setBusy(false);
      setProblem(result.error);
      return;
    }
    track('restaurant_deleted', { restaurant: restaurant.slug, guests: settings.guests });
    // Busy until the next page is there. This one is about nothing any more.
    startTransition(() => {
      router.replace(dashboard);
      onClose();
      setBusy(false);
    });
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={tStaff('settingsPage.remove.question.title', { restaurant: restaurant.name })}
      description={[loss, tStaff('settingsPage.remove.question.body')].filter(Boolean).join(' ')}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {tStaff('menuPage.cancel')}
          </Button>
          <Button type="submit" form={formId} variant="destructive" loading={busy}>
            {tStaff('settingsPage.remove.question.confirm')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(event: SubmitEvent<HTMLFormElement>) => void submit(event)}
      >
        {problem === null || problem === 'wrong_name' ? null : (
          <Banner tone="danger" title={settingsProblem(problem, restaurant.name)} />
        )}
        <TextInput
          ref={nameRef}
          label={tStaff('settingsPage.remove.question.field')}
          placeholder={restaurant.name}
          value={typed}
          maxLength={MAX_RESTAURANT_NAME_LENGTH}
          autoComplete="off"
          error={
            problem === 'wrong_name' ? settingsProblem('wrong_name', restaurant.name) : undefined
          }
          onChange={(event) => {
            setTyped(event.target.value);
            if (problem === 'wrong_name') setProblem(null);
          }}
        />
      </form>
    </Modal>
  );
}
