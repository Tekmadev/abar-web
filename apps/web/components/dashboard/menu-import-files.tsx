'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { MAX_IMPORT_FILES } from '@tekmadev/abar-shared/menu-limits';
import { FileText, Image as ImageIcon, type LucideIcon, Sheet, X } from 'lucide-react';
import { type DragEvent, useRef, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button, IconButton } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field-base';
import { Progress } from '@/components/ui/progress';
import { usePageLive } from '@/components/ui/typed-before-hydration';
import { cn } from '@/lib/cn';
import {
  type ChosenFile,
  IMPORT_ACCEPT,
  importFileKind,
  megabytes,
} from '@/lib/dashboard/import-flow';

const ICONS = { pdf: FileText, photo: ImageIcon, sheet: Sheet } satisfies Record<
  ReturnType<typeof importFileKind>,
  LucideIcon
>;

/** One address for each photo, as long as the page has the file. */
const previews = new WeakMap<File, string>();
function previewOf(file: File): string {
  const known = previews.get(file);
  if (known !== undefined) return known;
  const address = URL.createObjectURL(file);
  previews.set(file, address);
  return address;
}

export interface ImportFilesProps {
  files: readonly ChosenFile[];
  /** What is wrong with files that were left out. */
  problems: readonly string[];
  /** Why the menu was not sent. */
  problem: string | null;
  /** How much is sent, 0 to 1, or null while nothing is being sent. */
  sending: number | null;
  onAdd: (files: readonly File[]) => void;
  onRemove: (id: string) => void;
  onStart: () => void;
  onStop: () => void;
}

/** Choosing the files of a menu, and sending them. */
export function ImportFiles({
  files,
  problems,
  problem,
  sending,
  onAdd,
  onRemove,
  onStart,
  onStop,
}: ImportFilesProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const live = usePageLive();
  const [over, setOver] = useState(false);
  const busy = sending !== null;
  const none = files.length === 0;

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    if (!busy) onAdd([...event.dataTransfer.files]);
  };
  const remove = (id: string) => {
    // The button goes with its file: on to the next one, or to choosing again.
    const buttons = [...(listRef.current?.querySelectorAll<HTMLElement>('button') ?? [])];
    const at = files.findIndex((file) => file.id === id);
    (buttons[at + 1] ?? buttons[at - 1] ?? chooseRef.current)?.focus();
    onRemove(id);
  };

  const choose = (
    <Button
      ref={chooseRef}
      variant={none ? 'primary' : 'secondary'}
      disabled={!live || busy || files.length >= MAX_IMPORT_FILES}
      onClick={() => inputRef.current?.click()}
    >
      {tStaff(none ? 'menuImport.choose.action' : 'menuImport.choose.more')}
    </Button>
  );

  return (
    <>
      <div className="flex max-w-xl flex-col gap-1">
        <h1
          tabIndex={-1}
          data-import-focus={busy ? undefined : true}
          className="font-heading text-h1 text-balance text-ink focus-visible:outline-none"
        >
          {tStaff('menuImport.title')}
        </h1>
        <p className="text-body text-pretty text-muted">{tStaff('menuImport.body')}</p>
      </div>

      {problem === null ? null : <Banner tone="danger" title={problem} />}

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={IMPORT_ACCEPT}
        aria-label={tStaff('menuImport.choose.files')}
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          onAdd([...(event.target.files ?? [])]);
          // The same file can be chosen again after it was taken off.
          event.target.value = '';
        }}
      />

      {/* Dropping files is a shortcut for a mouse; the button does the same for everyone. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- as above */}
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!busy) setOver(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={drop}
        className={cn(
          'flex flex-col rounded-card bg-surface ring-line transition-colors duration-(--abar-duration-fast) ease-move',
          over && 'bg-primary-soft ring-ink',
        )}
      >
        {none ? null : (
          <ul
            ref={listRef}
            aria-label={tStaff('menuImport.choose.files')}
            className={cn('flex flex-col divide-y divide-line', !busy && 'border-b border-line')}
          >
            {files.map((file) => (
              <FileLine
                key={file.id}
                file={file}
                disabled={busy}
                onRemove={() => {
                  remove(file.id);
                }}
              />
            ))}
          </ul>
        )}
        <div className={cn('flex flex-col gap-3 p-4 sm:p-5', none && 'sm:p-8', busy && 'hidden')}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {choose}
            <span className="text-small text-muted pointer-coarse:hidden">
              {tStaff('menuImport.choose.drop')}
            </span>
          </div>
          {none ? (
            <div className="flex flex-col gap-0.5 text-small text-pretty text-muted">
              <p>{tStaff('menuImport.choose.kinds', { max: MAX_IMPORT_FILES })}</p>
              <p>{tStaff('menuImport.choose.tip')}</p>
            </div>
          ) : null}
          {problems.length === 0 ? null : (
            <div role="alert" className="flex flex-col gap-1">
              {problems.map((text, index) => (
                <FieldError key={text} id={`import-file-${String(index)}`}>
                  {text}
                </FieldError>
              ))}
            </div>
          )}
        </div>
      </div>

      {sending === null ? (
        none ? null : (
          <Button size="lg" className="self-start max-sm:w-full" onClick={onStart}>
            {tStaff('menuImport.choose.start')}
          </Button>
        )
      ) : (
        <section aria-label={tStaff('menuImport.sending.title')} className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-body font-semibold text-ink">{tStaff('menuImport.sending.title')}</p>
            <span className="text-small text-muted tabular-nums">
              {tStaff('menuImport.sending.percent', { percent: Math.round(sending * 100) })}
            </span>
          </div>
          <Progress
            hideLabel
            label={tStaff('menuImport.sending.title')}
            value={Math.round(sending * 100)}
          />
          <div className="flex items-center justify-between gap-4">
            <p className="text-small text-muted">{tStaff('menuImport.sending.body')}</p>
            <Button data-import-focus variant="secondary" size="sm" onClick={onStop}>
              {tStaff('menuImport.sending.cancel')}
            </Button>
          </div>
        </section>
      )}
    </>
  );
}

function FileLine({
  file: { file, type },
  disabled,
  onRemove,
}: {
  file: ChosenFile;
  disabled: boolean;
  onRemove: () => void;
}) {
  const kind = importFileKind(type);
  const Icon = ICONS[kind];
  // Not every browser draws an iPhone photo (HEIC): then it is an icon.
  const [drawn, setDrawn] = useState(kind === 'photo');
  return (
    <li className="flex items-center gap-3 py-2 ps-4 pe-2 sm:ps-5">
      <span
        aria-hidden="true"
        className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-checkbox bg-sunken text-ink"
      >
        {drawn ? (
          // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/no-noninteractive-element-interactions -- a file of this browser
          <img
            src={previewOf(file)}
            alt=""
            decoding="async"
            className="size-full object-cover"
            onError={() => {
              setDrawn(false);
            }}
          />
        ) : (
          <Icon className="size-5" />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body font-medium text-ink">{file.name}</span>
        <span className="text-small text-muted">
          {tStaff('menuImport.choose.facts', {
            kind: tStaff(`menuImport.choose.${kind}`),
            size: megabytes(file.size),
          })}
        </span>
      </span>
      <IconButton
        variant="quiet"
        label={tStaff('menuImport.choose.remove', { name: file.name })}
        icon={<X />}
        disabled={disabled}
        onClick={onRemove}
      />
    </li>
  );
}
