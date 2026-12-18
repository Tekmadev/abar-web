'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import {
  normalizeRewardCode,
  parseAccountQrPayload,
  parseRewardQrPayload,
} from '@tekmadev/abar-shared/rules';
import { CameraOff, SwitchCamera } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';

import { IconButton } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/cn';

import { useQrCamera } from './use-qr-camera';

/** What staff scan: a guest's reward, or their account. */
export interface ScannedCode {
  kind: 'reward' | 'points';
  code: string;
}

/**
 * Reads a scanned QR code: Abar's own payload for a reward or an account, or a bare reward code. A
 * bare account code is not read, since a table's code looks the same.
 */
export function scannedCode(text: string): ScannedCode | null {
  const account = parseAccountQrPayload(text);
  if (account !== null) return { kind: 'points', code: account };
  const reward = parseRewardQrPayload(text) ?? normalizeRewardCode(text);
  return reward === null ? null : { kind: 'reward', code: reward };
}

/** The camera, until it sees a guest's reward or account. Any other code says what it is not. */
export function QrScanner({
  onCode,
  busy,
}: {
  onCode: (scanned: ScannedCode) => void;
  busy: boolean;
}) {
  const [wrong, setWrong] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const camera = useQrCamera(
    videoRef,
    useCallback(
      (text: string) => {
        if (busy) return;
        const scanned = scannedCode(text);
        setWrong(scanned === null);
        if (scanned !== null) onCode(scanned);
      },
      [onCode, busy],
    ),
  );

  if (camera.state === 'denied' || camera.state === 'none') {
    return (
      <EmptyState
        icon={<CameraOff />}
        title={tStaff(`redeem.scan.${camera.state}Title`)}
        body={tStaff(`redeem.scan.${camera.state}Body`)}
        className="rounded-card bg-surface ring-line"
      />
    );
  }
  const starting = camera.state === 'starting';
  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-square w-full overflow-hidden rounded-card bg-ink md:aspect-4/3">
        <video
          ref={videoRef}
          muted
          playsInline
          aria-hidden="true"
          className={cn(
            'size-full object-cover transition-opacity duration-(--abar-duration-base) ease-enter',
            starting && 'opacity-0',
            camera.mirrored && '-scale-x-100',
          )}
        />
        {starting || busy ? (
          <div className="absolute inset-0 flex items-center justify-center text-surface">
            <Spinner />
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[14%] rounded-sheet border-2 border-surface"
          />
        )}
        {camera.switchCamera === null ? null : (
          <IconButton
            variant="surface"
            label={tStaff('redeem.scan.switchCamera')}
            icon={<SwitchCamera />}
            onClick={camera.switchCamera}
            className="absolute right-3 bottom-3"
          />
        )}
      </div>
      <p role="status" className={cn('min-h-6 text-small', wrong ? 'text-danger' : 'text-muted')}>
        {starting
          ? tStaff('redeem.scan.starting')
          : wrong
            ? tStaff('redeem.scan.wrongCode')
            : tStaff('redeem.scan.ready')}
      </p>
    </div>
  );
}
