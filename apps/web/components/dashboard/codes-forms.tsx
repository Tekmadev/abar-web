'use client';

import { MAX_TABLE_LABEL_LENGTH } from '@tekmadev/abar-shared/constants';
import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { MAX_TABLES } from '@tekmadev/abar-shared/opening';
import type { RestaurantTable } from '@tekmadev/abar-shared/schemas';
import { Download } from 'lucide-react';
import { type SubmitEvent, useEffect, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { TextButton, textButtonVariants } from '@/components/ui/text-button';
import { TextInput } from '@/components/ui/text-input';
import { removeTableAction, renameTableAction } from '@/lib/dashboard/opening-actions';
import {
  openingAnswer,
  type OpeningProblem,
  tableName,
  tablesProblem,
  typedTables,
} from '@/lib/dashboard/opening-flow';

/** More tables, by their names or as a range. */
export function AddTablesModal({
  open,
  onAdd,
  onClose,
}: {
  open: boolean;
  onAdd: (labels: readonly string[]) => Promise<OpeningProblem | null>;
  onClose: () => void;
}) {
  const [names, setNames] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const namesRef = useRef<HTMLInputElement>(null);

  const refuse = (message: string) => {
    setProblem(message);
    namesRef.current?.focus();
  };
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const typed = typedTables(names);
    if (!typed.ok) {
      const max = typed.error === 'too_many' ? MAX_TABLES : MAX_TABLE_LABEL_LENGTH;
      refuse(tStaff(`codesPage.errors.${typed.error}`, { max }));
      return;
    }
    setBusy(true);
    const wrong = await onAdd(typed.labels);
    setBusy(false);
    if (wrong === null) onClose();
    else refuse(tablesProblem(wrong));
  };

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
      title={tStaff('codesPage.add.title')}
      initialFocus={namesRef}
    >
      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
        <TextInput
          ref={namesRef}
          label={tStaff('codesPage.add.names')}
          hint={tStaff('codesPage.add.namesHint')}
          value={names}
          autoComplete="off"
          error={problem ?? undefined}
          onChange={(event) => {
            setNames(event.target.value);
            setProblem(null);
          }}
        />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {tStaff('codesPage.add.cancel')}
          </Button>
          <Button type="submit" loading={busy}>
            {tStaff('codesPage.add.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * One table: its name, its code as a picture, and taking it away, which asks first in the same
 * window, because its printed card stops working.
 */
export function EditTableModal({
  open,
  table,
  pictureHref,
  onClose,
  onDone,
}: {
  open: boolean;
  table: RestaurantTable;
  pictureHref: string | null;
  onClose: () => void;
  onDone: (kind: 'renamed' | 'removed', table: string) => void;
}) {
  const [name, setName] = useState(table.label);
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState<OpeningProblem | 'missing' | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  const shown = tableName(table.label);

  useEffect(() => {
    if (removing) keepRef.current?.focus();
  }, [removing]);

  const save = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const label = name.replace(/\s+/g, ' ').trim();
    if (label === '') {
      setProblem('missing');
      nameRef.current?.focus();
      return;
    }
    if (label === table.label) {
      onClose();
      return;
    }
    setBusy(true);
    const result = await openingAnswer(renameTableAction(table.id, label));
    setBusy(false);
    if (result.ok) {
      onDone('renamed', tableName(label));
      return;
    }
    setProblem(result.error);
    nameRef.current?.focus();
  };
  const remove = async () => {
    if (busy) return;
    setBusy(true);
    const result = await openingAnswer(removeTableAction(table.id));
    setBusy(false);
    if (result.ok) onDone('removed', shown);
    else setProblem(result.error);
  };
  const close = () => {
    if (!busy) onClose();
  };

  if (removing) {
    return (
      <Modal
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={tStaff('codesPage.removeForm.title', { table: shown })}
        description={tStaff('codesPage.removeForm.body')}
        actions={
          <>
            <Button ref={keepRef} variant="secondary" disabled={busy} onClick={close}>
              {tStaff('codesPage.removeForm.cancel')}
            </Button>
            <Button variant="destructive" loading={busy} onClick={() => void remove()}>
              {tStaff('codesPage.removeForm.confirm')}
            </Button>
          </>
        }
      >
        {problem === null || problem === 'missing' ? null : (
          <Banner tone="danger" title={tablesProblem(problem)} />
        )}
      </Modal>
    );
  }
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title={tStaff('codesPage.editForm.title', { table: shown })}
      initialFocus={nameRef}
    >
      <form noValidate onSubmit={(event) => void save(event)} className="flex flex-col gap-5">
        <TextInput
          ref={nameRef}
          label={tStaff('codesPage.editForm.name')}
          hint={tStaff('codesPage.editForm.hint')}
          value={name}
          maxLength={MAX_TABLE_LABEL_LENGTH}
          autoComplete="off"
          error={
            problem === null
              ? undefined
              : problem === 'missing'
                ? tStaff('codesPage.errors.name')
                : tablesProblem(problem)
          }
          onChange={(event) => {
            setName(event.target.value);
            setProblem(null);
          }}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-6 border-t border-line pt-2">
          {pictureHref === null ? null : (
            <a
              href={pictureHref}
              download
              className={textButtonVariants({ size: 'touch', className: 'gap-2' })}
            >
              <Download aria-hidden="true" className="size-5" />
              {tStaff('codesPage.list.picture')}
            </a>
          )}
          <TextButton
            size="touch"
            className="text-danger"
            disabled={busy}
            onClick={() => {
              setProblem(null);
              setRemoving(true);
            }}
          >
            {tStaff('codesPage.editForm.remove')}
          </TextButton>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" disabled={busy} onClick={close}>
            {tStaff('codesPage.editForm.cancel')}
          </Button>
          <Button type="submit" loading={busy}>
            {tStaff('codesPage.editForm.save')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
