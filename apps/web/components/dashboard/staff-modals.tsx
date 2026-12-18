'use client';

import {
  MAX_STAFF,
  MAX_STAFF_NAME_LENGTH,
  STAFF_PIN_MAX_LENGTH,
} from '@tekmadev/abar-shared/constants';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { isEasyPin, isStaffPin } from '@tekmadev/abar-shared/rules';
import type { StaffMember } from '@tekmadev/abar-shared/schemas';
import { type SubmitEvent, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { TextButton } from '@/components/ui/text-button';
import { TextInput } from '@/components/ui/text-input';
import { addStaffAction, removeStaffAction, setStaffPinAction } from '@/lib/dashboard/actions';
import type { StaffActionResult } from '@/lib/dashboard/flow';
import { suggestPin } from '@/lib/dashboard/suggest-pin';

/** What the PIN form is for: someone new, a new PIN, or a person who is back. */
export type StaffPinTask =
  | { kind: 'add' }
  | { kind: 'pin'; person: StaffMember }
  | { kind: 'bringBack'; person: StaffMember };

type StaffProblem = Extract<StaffActionResult, { ok: false }>['error'];

function problemMessage(problem: StaffProblem): string {
  if (problem === 'signed_out' || problem === 'unavailable') {
    return tStaff('staffPage.errors.failed');
  }
  return tStaff(`staffPage.errors.${problem}`, { max: MAX_STAFF });
}

/** The network failing is an answer like any other. */
async function answer(action: Promise<StaffActionResult>): Promise<StaffActionResult> {
  try {
    return await action;
  } catch {
    return { ok: false, error: 'unavailable' };
  }
}

const PIN_PROBLEMS: readonly StaffProblem[] = ['invalid_pin', 'easy_pin', 'pin_taken'];

function heading(task: StaffPinTask): { title: string; body: string | undefined } {
  switch (task.kind) {
    case 'add':
      return { title: tStaff('staffPage.form.addTitle'), body: undefined };
    case 'pin':
      return {
        title: tStaff('staffPage.form.pinTitle', { name: task.person.name }),
        body: task.person.has_pin ? tStaff('staffPage.form.pinBody') : undefined,
      };
    case 'bringBack':
      return {
        title: tStaff('staffPage.form.bringBackTitle', { name: task.person.name }),
        body: tStaff('staffPage.form.bringBackBody'),
      };
  }
}

/**
 * Gives someone a PIN. The owner sees the digits while typing, because they have to tell the
 * person; after "Save" nobody can read them again.
 */
export function StaffPinModal({
  open,
  task,
  restaurantId,
  onClose,
  onDone,
}: {
  open: boolean;
  task: StaffPinTask;
  restaurantId: string;
  onClose: () => void;
  onDone: (staff: StaffMember, pin: string, kind: StaffPinTask['kind']) => void;
}) {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [problems, setProblems] = useState<readonly StaffProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const { title, body } = heading(task);
  const nameProblem = problems.find((problem) => problem === 'invalid_name');
  const pinProblem = problems.find((problem) => PIN_PROBLEMS.includes(problem));
  const otherProblem = problems.find(
    (problem) => problem !== nameProblem && problem !== pinProblem,
  );
  /** A field someone is fixing stops saying it is wrong. */
  const clear = (solved: StaffProblem | undefined) => {
    if (solved !== undefined) setProblems(problems.filter((problem) => problem !== solved));
  };

  /** Says everything that is wrong, each at its field, and goes to the first one. */
  const refuse = (wrong: readonly StaffProblem[]) => {
    setProblems(wrong);
    if (wrong.includes('invalid_name')) nameRef.current?.focus();
    else if (wrong.some((problem) => PIN_PROBLEMS.includes(problem))) pinRef.current?.focus();
  };

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    const wrong: StaffProblem[] = [];
    if (task.kind === 'add' && trimmed === '') wrong.push('invalid_name');
    if (!isStaffPin(pin)) wrong.push('invalid_pin');
    else if (isEasyPin(pin)) wrong.push('easy_pin');
    refuse(wrong);
    if (wrong.length > 0) return;
    setBusy(true);
    const result = await answer(
      task.kind === 'add'
        ? addStaffAction(restaurantId, trimmed, pin)
        : setStaffPinAction(task.person.id, pin),
    );
    setBusy(false);
    if (result.ok) onDone(result.staff, pin, task.kind);
    else refuse([result.error]);
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={title}
      description={body}
      initialFocus={task.kind === 'add' ? nameRef : pinRef}
    >
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
        {otherProblem === undefined ? null : (
          <Banner tone="danger" title={problemMessage(otherProblem)} />
        )}
        {task.kind === 'add' ? (
          <TextInput
            ref={nameRef}
            label={tStaff('staffPage.form.name')}
            hint={tStaff('staffPage.form.nameHint')}
            value={name}
            maxLength={MAX_STAFF_NAME_LENGTH}
            autoComplete="off"
            error={nameProblem === undefined ? undefined : problemMessage(nameProblem)}
            onChange={(event) => {
              setName(event.target.value);
              clear(nameProblem);
            }}
          />
        ) : null}
        <div className="flex flex-col items-start">
          <TextInput
            ref={pinRef}
            label={tStaff('staffPage.form.pin')}
            hint={tStaff('staffPage.form.pinHint')}
            value={pin}
            inputMode="numeric"
            autoComplete="off"
            className="w-full"
            inputClassName="tabular-nums"
            error={pinProblem === undefined ? undefined : problemMessage(pinProblem)}
            onChange={(event) => {
              setPin(event.target.value.replace(/\D/g, '').slice(0, STAFF_PIN_MAX_LENGTH));
              clear(pinProblem);
            }}
          />
          <TextButton
            size="touch"
            onClick={() => {
              setPin(suggestPin());
              clear(pinProblem);
            }}
          >
            {tStaff('staffPage.form.suggest')}
          </TextButton>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {tStaff('staffPage.form.cancel')}
          </Button>
          <Button type="submit" loading={busy} disabled={busy}>
            {tStaff('staffPage.form.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Asks before someone's PIN stops working. They can be brought back. */
export function RemoveStaffModal({
  open,
  person,
  onClose,
  onDone,
}: {
  open: boolean;
  person: StaffMember;
  onClose: () => void;
  onDone: (staff: StaffMember) => void;
}) {
  const [problem, setProblem] = useState<StaffProblem | null>(null);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    setProblem(null);
    const result = await answer(removeStaffAction(person.id));
    setBusy(false);
    if (result.ok) onDone(result.staff);
    else setProblem(result.error);
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={tStaff('staffPage.remove.title', { name: person.name })}
      description={tStaff('staffPage.remove.body')}
      actions={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {tStaff('staffPage.remove.keep')}
          </Button>
          <Button
            variant="destructive"
            loading={busy}
            disabled={busy}
            onClick={() => void remove()}
          >
            {tStaff('staffPage.remove.confirm')}
          </Button>
        </>
      }
    >
      {problem === null ? null : <Banner tone="danger" title={problemMessage(problem)} />}
    </Modal>
  );
}
