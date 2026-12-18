'use client';

import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';

import { createQrReader } from '@/lib/redeem/read-qr';

/** Which camera the screen uses, kept on the device: a tablet on a stand needs its front one. */
export const CAMERA_STORAGE_KEY = 'abar.redeem.camera';
type Facing = 'environment' | 'user';

/** Looks at the picture this often: quick enough to feel instant, light on an old tablet. */
const LOOK_MS = 150;

/** `denied`: the browser or the person said no. `none`: no camera, or it is in use. */
export type CameraState = 'starting' | 'ready' | 'denied' | 'none';

function rememberedFacing(): Facing {
  try {
    return window.localStorage.getItem(CAMERA_STORAGE_KEY) === 'user' ? 'user' : 'environment';
  } catch {
    return 'environment';
  }
}

export interface QrCamera {
  state: CameraState;
  /** The front camera shows like a mirror, so people move the phone the right way. */
  mirrored: boolean;
  /** Set when the device has more than one camera. */
  switchCamera: (() => void) | null;
}

/**
 * The camera, looking for a QR code while the component shows. `onRead` gets every code it sees,
 * again and again while it stays in the picture; the camera stops when the component goes.
 */
export function useQrCamera(
  videoRef: RefObject<HTMLVideoElement | null>,
  onRead: (text: string) => void,
): QrCamera {
  const [state, setState] = useState<CameraState>('starting');
  // Only ever rendered after a tap, so in the browser.
  const [facing, setFacing] = useState<Facing>(rememberedFacing);
  const [shown, setShown] = useState<Facing | null>(null);
  const [several, setSeveral] = useState(false);
  const read = useRef(onRead);
  useEffect(() => {
    read.current = onRead;
  }, [onRead]);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;

    const start = async () => {
      // Missing on http and in old browsers, whatever the types say.
      const media = (navigator as { mediaDevices?: MediaDevices }).mediaDevices;
      if (media === undefined) {
        setState('none');
        return;
      }
      try {
        const reader = createQrReader();
        stream = await media.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        const video = videoRef.current;
        if (stopped || video === null) return;
        video.srcObject = stream;
        await video.play();
        const look = await reader;
        const devices = await media.enumerateDevices();
        // Set from outside while this waited.
        if (stopped as boolean) return;
        setSeveral(devices.filter((device) => device.kind === 'videoinput').length > 1);
        // A laptop's one camera says nothing about where it faces: it is a front camera.
        setShown(
          stream.getVideoTracks()[0]?.getSettings().facingMode === 'environment'
            ? 'environment'
            : 'user',
        );
        setState('ready');
        const next = async () => {
          try {
            const text = await look(video);
            if (stopped) return;
            if (text !== null) read.current(text);
          } catch {
            // A picture that could not be read: the next one may.
          }
          if (!stopped) timer = window.setTimeout(() => void next(), LOOK_MS);
        };
        void next();
      } catch (error) {
        if (stopped) return;
        const refused =
          error instanceof DOMException &&
          (error.name === 'NotAllowedError' || error.name === 'SecurityError');
        setState(refused ? 'denied' : 'none');
      } finally {
        if (stopped)
          stream?.getTracks().forEach((track) => {
            track.stop();
          });
      }
    };
    void start();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => {
        track.stop();
      });
    };
  }, [facing, videoRef]);

  const switchCamera = useCallback(() => {
    const next: Facing = facing === 'user' ? 'environment' : 'user';
    try {
      window.localStorage.setItem(CAMERA_STORAGE_KEY, next);
    } catch {
      // Kept until the page goes.
    }
    setState('starting');
    setFacing(next);
  }, [facing]);

  return {
    state,
    mirrored: shown === 'user',
    switchCamera: several ? switchCamera : null,
  };
}
