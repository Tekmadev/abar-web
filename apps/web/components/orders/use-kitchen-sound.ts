'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

/** Where the screen remembers that the kitchen turned the sound off. */
export const SOUND_STORAGE_KEY = 'abar.orders.sound';

/** The chime: two rising notes, short and bright enough to carry over a kitchen. */
const NOTES = [
  { hz: 880, at: 0 },
  { hz: 1318.5, at: 0.18 },
] as const;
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
  /** Plays the chime when the sound is on and the browser allows it. */
  chime: () => void;
}

/**
 * The new-order chime, made with Web Audio (no file to load). Browsers play sound only after a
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

  const play = useCallback((context: AudioContext) => {
    const start = context.currentTime + 0.02;
    for (const note of NOTES) {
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
    if (context !== null) play(context);
  }, [unlock, play]);

  const turnOff = useCallback(() => {
    wantedRef.current = false;
    rememberSound(false);
  }, []);

  const chime = useCallback(() => {
    const context = contextRef.current;
    if (wantedRef.current && context?.state === 'running') play(context);
  }, [play]);

  return { wanted, ready, turnOn, turnOff, chime };
}
