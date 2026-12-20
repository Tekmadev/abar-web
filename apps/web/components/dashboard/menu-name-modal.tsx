'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { type SubmitEvent, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { TextInput } from '@/components/ui/text-input';

const MAX_MENU_NAME_LENGTH = 60;

/** A menu's name: for a new one, or instead of the one it has. */
export function MenuNameModal({
  open,
  name: current,
  leaving = false,
  onSave,
  onClose,
}: {
  open: boolean;
  /** Null for a new menu. */
  name: string | null;
  /** The page of the new menu is on its way. */
  leaving?: boolean;
  /** Saves it, and says what went wrong, or null when nothing did. */
  onSave: (name: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [name, setName] = useState(current ?? '');
  const [missing, setMissing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = saving || leaving;
  const nameRef = useRef<HTMLInputElement>(null);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    setMissing(name.trim() === '');
    if (name.trim() === '') {
      nameRef.current?.focus();
      return;
    }
    setSaving(true);
    const wrong = await onSave(name);
    setSaving(false);
    setProblem(wrong);
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={tStaff(
        current === null ? 'menuPage.nameForm.addTitle' : 'menuPage.nameForm.renameTitle',
      )}
      initialFocus={nameRef}
    >
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
        {problem === null ? null : <Banner tone="danger" title={problem} />}
        <TextInput
          ref={nameRef}
          label={tStaff('menuPage.nameForm.name')}
          hint={tStaff('menuPage.nameForm.hint')}
          value={name}
          maxLength={MAX_MENU_NAME_LENGTH}
          autoComplete="off"
          error={missing ? tStaff('menuPage.errors.name') : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setMissing(false);
          }}
        />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {tStaff('menuPage.cancel')}
          </Button>
          <Button type="submit" loading={busy}>
            {tStaff(current === null ? 'menuPage.nameForm.add' : 'menuPage.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
