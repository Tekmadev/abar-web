'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

/** Where the screen remembers that the kitchen turned the sound off. */
export const SOUND_STORAGE_KEY = 'abar.orders.sound';

/** The sounds a restaurant's screen makes, each told apart without looking up. */
const SOUNDS = {
  /** A new order: two rising notes, short and bright enough to carry over a kitchen. */
  order: [
    { hz: 880, at: 0 },
    { hz: 1318.5, at: 0.18 },
  ],
  /** A reward is redeemed: three quick steps up. */
  redeemed: [
    { hz: 659.3, at: 0 },
    { hz: 830.6, at: 0.1 },
    { hz: 987.8, at: 0.2 },
  ],
  /** A code that cannot be used: one low note, twice. */
  refused: [
    { hz: 220, at: 0 },
    { hz: 220, at: 0.22 },
  ],
} as const;
export type KitchenSoundName = keyof typeof SOUNDS;

const NOTE_SECONDS = 0.32;
const VOLUME = 0.35;
/** A press that ends with no click (a scroll, a drag) still shows the sound on after this. */
const PRESS_SETTLE_MS = 500;

type AudioContextClass = typeof AudioContext;

function audioContextClass(): AudioContextClass | null {
  const scope = window as unknown as {
    AudioContext?: AudioContextClass;
    webkitAudioContext?: AudioContextClass;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

/** Whether someone has tapped this page since it loaded, where the browser says so. */
function activatedBefore(): boolean {
  const { userActivation } = navigator as { userActivation?: UserActivation };
  return userActivation?.hasBeenActive ?? false;
}

// The choice, kept on the device. When storage is blocked it holds until the page reloads.
const listeners = new Set<() => void>();
let chosenOff: boolean | null = null;

function soundOff(): boolean {
  if (chosenOff !== null) return chosenOff;
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) === 'off';
  } catch {
    return false;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

function rememberSound(on: boolean): void {
  chosenOff = !on;
  try {
    if (on) window.localStorage.removeItem(SOUND_STORAGE_KEY);
    else window.localStorage.setItem(SOUND_STORAGE_KEY, 'off');
  } catch {
    // Kept in memory only.
  }
  for (const listener of listeners) listener();
}

export interface KitchenSound {
  /** The kitchen wants a sound (the default). */
  wanted: boolean;
  /** The browser will play it: someone has tapped the page since it loaded. */
  ready: boolean;
  /** Turns the sound on, from a tap, and plays the chime once so staff hear it. */
  turnOn: () => void;
  turnOff: () => void;
  /** Plays a sound when the sound is on and the browser allows it. */
  play: (sound: KitchenSoundName) => void;
}

/**
 * The screen's sounds, made with Web Audio (no file to load). Browsers play sound only after a
 * tap on the page, so until then the screen asks for one (`wanted && !ready`); any tap anywhere
 * counts. Turning it off is remembered on this device.
 */
export function useKitchenSound(): KitchenSound {
  // On the server and while hydrating: on, as most screens are.
  const wanted = !useSyncExternalStore(subscribe, soundOff, () => false);
  const [ready, setReady] = useState(false);
  const contextRef = useRef<AudioContext | null>(null);
  const wantedRef = useRef(wanted);
  useEffect(() => {
    wantedRef.current = wanted;
  }, [wanted]);

  // The tap that lets the sound play is often a tap on an order's button. The prompt that goes
  // away once the sound is ready would move the cards under that finger before the tap ends, and
  // the tap would miss its button. So a change during a press shows once the press is over.
  const pressing = useRef(false);
  const settled = useRef<boolean | null>(null);
  const show = useCallback((running: boolean) => {
    if (pressing.current) settled.current = running;
    else setReady(running);
  }, []);
  const pressOver = useCallback(() => {
    pressing.current = false;
    if (settled.current !== null) setReady(settled.current);
    settled.current = null;
  }, []);

  const unlock = useCallback((): AudioContext | null => {
    let context = contextRef.current;
    if (context === null) {
      const Context = audioContextClass();
      if (Context === null) return null;
      const created = new Context();
      created.addEventListener('statechange', () => {
        show(created.state === 'running');
      });
      contextRef.current = created;
      context = created;
    }
    if (context.state !== 'running') void context.resume();
    show(context.state === 'running');
    return context;
  }, [show]);

  const sound = useCallback((context: AudioContext, name: KitchenSoundName) => {
    const start = context.currentTime + 0.02;
    for (const note of SOUNDS[name]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = note.hz;
      gain.gain.setValueAtTime(0.0001, start + note.at);
      gain.gain.exponentialRampToValueAtTime(VOLUME, start + note.at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + note.at + NOTE_SECONDS);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start + note.at);
      oscillator.stop(start + note.at + NOTE_SECONDS + 0.05);
    }
  }, []);

  useEffect(() => {
    // Any tap on the page lets the browser play the chime later.
    let timer: number | undefined;
    const onPress = () => {
      window.clearTimeout(timer);
      pressing.current = true;
      if (wantedRef.current) unlock();
    };
    const onKey = () => {
      if (wantedRef.current) unlock();
    };
    // The click comes after the button has had it (bubbling, last), and on a touch screen after
    // the finger lifts.
    const onClick = () => {
      window.clearTimeout(timer);
      pressOver();
    };
    const onRelease = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(pressOver, PRESS_SETTLE_MS);
    };
    // Someone tapped before this screen showed (coming from the Orders screen): ready already.
    if (wantedRef.current && activatedBefore()) unlock();
    window.addEventListener('pointerdown', onPress, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('click', onClick);
    window.addEventListener('pointerup', onRelease, true);
    window.addEventListener('pointercancel', onRelease, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('click', onClick);
      window.removeEventListener('pointerup', onRelease, true);
      window.removeEventListener('pointercancel', onRelease, true);
      void contextRef.current?.close();
      contextRef.current = null;
    };
  }, [unlock, pressOver]);

  const turnOn = useCallback(() => {
    wantedRef.current = true;
    rememberSound(true);
    const context = unlock();
    if (context !== null) sound(context, 'order');
  }, [unlock, sound]);

  const turnOff = useCallback(() => {
    wantedRef.current = false;
    rememberSound(false);
  }, []);

  const play = useCallback(
    (name: KitchenSoundName) => {
      const context = contextRef.current;
      if (wantedRef.current && context?.state === 'running') sound(context, name);
    },
    [sound],
  );

  return { wanted, ready, turnOn, turnOff, play };
}
