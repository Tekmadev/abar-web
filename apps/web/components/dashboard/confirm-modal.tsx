'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';

/** Asks before something that cannot be taken back. Its words say what goes. */
export interface Question {
  title: string;
  body: ReactNode;
  confirm: string;
  /** What the other button says; "Cancel" unless staying is the point. */
  cancel?: string;
  onConfirm: () => void;
}

export function ConfirmModal({
  question,
  open,
  busy = false,
  onClose,
}: {
  /** The last question stays drawn while the modal fades. */
  question: Question | null;
  open: boolean;
  busy?: boolean;
  onClose: () => void;
}) {
  if (question === null) return null;
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={question.title}
      description={question.body}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {question.cancel ?? tStaff('menuPage.cancel')}
          </Button>
          <Button variant="destructive" loading={busy} onClick={question.onConfirm}>
            {question.confirm}
          </Button>
        </>
      }
    />
  );
}
