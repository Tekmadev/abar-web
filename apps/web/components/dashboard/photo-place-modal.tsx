'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, useId, useRef, useState } from 'react';

import { Button, IconButton } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field-base';
import { Modal } from '@/components/ui/modal';
import {
  type Area,
  areaOf,
  CENTERED,
  closestZoom,
  movePhoto,
  type Placing,
  zoomPhoto,
} from '@/lib/dashboard/photo-crop';
import type { OpenPhoto } from '@/lib/dashboard/photo-picture';

/** One press of an arrow key, as a part of the frame. */
const STEP = 0.05;
const ARROWS: Partial<Record<string, readonly [right: number, down: number]>> = {
  ArrowLeft: [-STEP, 0],
  ArrowRight: [STEP, 0],
  ArrowUp: [0, -STEP],
  ArrowDown: [0, STEP],
};

export interface PhotoPlaceModalProps {
  /** The photo to place. It stays while the window closes. */
  photo: OpenPhoto | null;
  open: boolean;
  saving: boolean;
  problem: string | null;
  /** "Use this photo", with the part of it that is in the frame. */
  onUse: (area: Area) => void;
  onClose: () => void;
}

/**
 * Moves and zooms a photo in the 4 by 3 frame guests see dishes in: with a finger or a mouse, or
 * with the arrow keys. It starts filling the frame, so "Use this photo" alone is enough.
 */
export function PhotoPlaceModal({
  photo,
  open,
  saving,
  problem,
  onUse,
  onClose,
}: PhotoPlaceModalProps) {
  const [placing, setPlacing] = useState<Placing>(CENTERED);
  const held = useRef<{ x: number; y: number } | null>(null);
  const problemId = useId();

  const move = (right: number, down: number) => {
    if (photo !== null && !saving) setPlacing((last) => movePhoto(photo, last, right, down));
  };
  const drag = (event: PointerEvent<HTMLButtonElement>) => {
    const from = held.current;
    if (from === null) return;
    const frame = event.currentTarget.getBoundingClientRect();
    held.current = { x: event.clientX, y: event.clientY };
    move((event.clientX - from.x) / frame.width, (event.clientY - from.y) / frame.height);
  };
  const letGo = () => {
    held.current = null;
  };
  const press = (event: KeyboardEvent<HTMLButtonElement>) => {
    const arrow = ARROWS[event.key];
    if (arrow === undefined) return;
    event.preventDefault();
    move(...arrow);
  };

  const area = photo === null ? null : areaOf(photo, placing);
  const closest = photo === null ? 1 : closestZoom(photo);
  return (
    <Modal
      open={open && photo !== null}
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
      title={tStaff('menuPage.dish.photo.place.title')}
      description={tStaff('menuPage.dish.photo.place.body')}
      actions={
        <>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            {tStaff('menuPage.cancel')}
          </Button>
          <Button
            loading={saving}
            aria-describedby={problem === null ? undefined : problemId}
            onClick={() => {
              if (area !== null) onUse(area);
            }}
          >
            {tStaff('menuPage.dish.photo.place.use')}
          </Button>
        </>
      }
    >
      {photo === null || area === null ? null : (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            aria-label={tStaff('menuPage.dish.photo.place.move')}
            className="relative block aspect-4/3 w-full cursor-grab touch-none overflow-hidden rounded-card bg-sunken focus-visible:focus-ring active:cursor-grabbing"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              held.current = { x: event.clientX, y: event.clientY };
            }}
            onPointerMove={drag}
            onPointerUp={letGo}
            onPointerCancel={letGo}
            onKeyDown={press}
          >
            {/* A file on this device, drawn as it is: nothing for next/image to make smaller. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.address}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none select-none"
              style={{
                width: `${String((photo.width / area.width) * 100)}%`,
                height: `${String((photo.height / area.height) * 100)}%`,
                left: `${String((-area.left / area.width) * 100)}%`,
                top: `${String((-area.top / area.height) * 100)}%`,
              }}
            />
          </button>
          {closest === 1 ? null : (
            <div className="flex justify-center gap-2">
              <IconButton
                variant="quiet"
                label={tStaff('menuPage.dish.photo.place.zoomOut')}
                icon={<ZoomOut />}
                disabled={saving || placing.zoom <= 1}
                onClick={() => {
                  setPlacing((last) => zoomPhoto(photo, last, 'out'));
                }}
              />
              <IconButton
                variant="quiet"
                label={tStaff('menuPage.dish.photo.place.zoomIn')}
                icon={<ZoomIn />}
                disabled={saving || placing.zoom >= closest}
                onClick={() => {
                  setPlacing((last) => zoomPhoto(photo, last, 'in'));
                }}
              />
            </div>
          )}
        </div>
      )}
      {problem === null ? null : (
        <div role="alert">
          <FieldError id={problemId}>{problem}</FieldError>
        </div>
      )}
    </Modal>
  );
}
