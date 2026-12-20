'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { ImageUp } from 'lucide-react';
import { type ChangeEvent, useEffect, useId, useRef, useState } from 'react';

import { PhotoTile } from '@/components/diner/parts';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field-base';
import { TextButton } from '@/components/ui/text-button';
import { uploadDishPhotoAction } from '@/lib/dashboard/menu-actions';
import { menuAnswer, type UploadPhotoResult } from '@/lib/dashboard/menu-flow';
import type { Area } from '@/lib/dashboard/photo-crop';
import { PHOTO_MIN_WIDTH } from '@/lib/dashboard/photo-limits';
import { closePhoto, cutPhoto, type OpenPhoto, openPhoto } from '@/lib/dashboard/photo-picture';
import { mediaUrl } from '@/lib/restaurants/labels';

import { menuProblemText } from './menu-words';
import { PhotoPlaceModal } from './photo-place-modal';
import { SetupSection } from './setup-parts';

/** What the phone's or the computer's file window offers. An iPhone turns its own format into JPEG. */
const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';

type PhotoProblem = Extract<UploadPhotoResult, { ok: false }>['error'];

function photoProblemText(problem: PhotoProblem): string {
  switch (problem) {
    case 'not_an_image':
      return tStaff('menuPage.dish.photo.errors.type');
    case 'too_small':
      return tStaff('menuPage.dish.photo.errors.small', { min: PHOTO_MIN_WIDTH });
    case 'unavailable':
      return tStaff('menuPage.dish.photo.errors.failed');
    case 'not_found':
    case 'signed_out':
      return menuProblemText(problem);
  }
}

export interface DishPhotoProps {
  restaurantId: string;
  /** Where the photo is stored, or null when the dish has none. */
  path: string | null;
  onChange: (path: string | null) => void;
}

/** The dish's photo: chosen, placed in its frame, stored at once, and on the dish once it is saved. */
export function DishPhoto({ restaurantId, path, onChange }: DishPhotoProps) {
  const [photo, setPhoto] = useState<{ opened: OpenPhoto; turn: number } | null>(null);
  const [placing, setPlacing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const problemId = useId();

  // The browser keeps a chosen file open until it is told otherwise.
  const opened = photo?.opened;
  useEffect(
    () => () => {
      if (opened !== undefined) closePhoto(opened);
    },
    [opened],
  );

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // The same file can be chosen again after a problem.
    event.target.value = '';
    if (file === undefined) return;
    setFileProblem(null);
    setSaveProblem(null);
    const result = await openPhoto(file);
    if (!result.ok) {
      setFileProblem(photoProblemText(result.error));
      return;
    }
    // The focus comes back here after the window. Safari gives a pressed button none, and the page
    // would jump to whatever had it before.
    chooseRef.current?.focus({ preventScroll: true });
    setPhoto((last) => ({ opened: result.photo, turn: (last?.turn ?? 0) + 1 }));
    setPlacing(true);
  };

  const use = async (area: Area) => {
    if (opened === undefined) return;
    setSaving(true);
    setSaveProblem(null);
    const picture = await cutPhoto(opened, area);
    const form = new FormData();
    if (picture !== null) form.set('photo', picture);
    const result: UploadPhotoResult =
      picture === null
        ? { ok: false, error: 'not_an_image' }
        : await menuAnswer(uploadDishPhotoAction(restaurantId, form));
    setSaving(false);
    if (!result.ok) {
      setSaveProblem(photoProblemText(result.error));
      return;
    }
    setPlacing(false);
    setStatus(tStaff('menuPage.dish.photo.added'));
    onChange(result.photoPath);
  };

  const stored = mediaUrl(path, 'card');
  return (
    <SetupSection title={tStaff('menuPage.dish.photo.title')}>
      <div className="flex flex-wrap items-center gap-4">
        {stored === null ? null : <PhotoTile src={stored} className="aspect-4/3 w-28 sm:w-32" />}
        <div className="flex flex-col items-start gap-1">
          <Button
            ref={chooseRef}
            variant="secondary"
            size="sm"
            leadingIcon={<ImageUp />}
            aria-describedby={fileProblem === null ? undefined : problemId}
            onClick={() => {
              fileRef.current?.click();
            }}
          >
            {tStaff(stored === null ? 'menuPage.dish.photo.add' : 'menuPage.dish.photo.change')}
          </Button>
          {stored === null ? (
            <p className="pt-1 text-small text-muted">{tStaff('menuPage.dish.photo.body')}</p>
          ) : (
            <TextButton
              size="touch"
              onClick={() => {
                setFileProblem(null);
                setStatus(tStaff('menuPage.dish.photo.removed'));
                onChange(null);
                // This button goes with the photo.
                chooseRef.current?.focus();
              }}
            >
              {tStaff('menuPage.dish.photo.remove')}
            </TextButton>
          )}
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={PHOTO_TYPES}
        aria-label={tStaff('menuPage.dish.photo.title')}
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => void choose(event)}
      />
      {fileProblem === null ? null : (
        <div role="alert">
          <FieldError id={problemId}>{fileProblem}</FieldError>
        </div>
      )}
      <p role="status" className="sr-only">
        {status}
      </p>
      <PhotoPlaceModal
        key={photo?.turn ?? 0}
        photo={opened ?? null}
        open={placing}
        saving={saving}
        problem={saveProblem}
        onUse={(area) => void use(area)}
        onClose={() => {
          setPlacing(false);
        }}
      />
    </SetupSection>
  );
}
