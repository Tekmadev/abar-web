import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SOUND_STORAGE_KEY, useKitchenSound } from './use-kitchen-sound';

/** A stand-in for Web Audio: starts suspended, as a browser keeps it until a tap, and counts notes. */
class FakeAudioContext extends EventTarget {
  static made: FakeAudioContext[] = [];
  state: AudioContextState = 'suspended';
  currentTime = 0;
  destination = {};
  notes = 0;
  closed = false;

  constructor() {
    super();
    FakeAudioContext.made.push(this);
  }

  resume(): Promise<void> {
    this.state = 'running';
    this.dispatchEvent(new Event('statechange'));
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }

  createOscillator() {
    const oscillator = {
      type: 'sine',
      frequency: { value: 0 },
      connect: (gain: unknown) => gain,
      start: () => {
        this.notes += 1;
      },
      stop: () => undefined,
    };
    return oscillator;
  }

  createGain() {
    return {
      gain: {
        setValueAtTime: () => undefined,
        exponentialRampToValueAtTime: () => undefined,
      },
      connect: (destination: unknown) => destination,
    };
  }
}

const tap = () => {
  fireEvent.pointerDown(window);
};

beforeEach(() => {
  FakeAudioContext.made = [];
  vi.stubGlobal('AudioContext', FakeAudioContext);
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.localStorage.clear();
});

describe('useKitchenSound', () => {
  it('wants the sound but waits for a tap before the browser can play it', () => {
    const { result } = renderHook(() => useKitchenSound());
    expect(result.current.wanted).toBe(true);
    expect(result.current.ready).toBe(false);
    act(() => {
      result.current.play('order');
    });
    expect(FakeAudioContext.made).toHaveLength(0);
  });

  it('is ready after the tap that ends in a click, not during it', () => {
    const { result } = renderHook(() => useKitchenSound());
    act(tap);
    // The browser may play now, but the screen does not move under the finger yet.
    expect(FakeAudioContext.made[0]?.state).toBe('running');
    expect(result.current.ready).toBe(false);

    act(() => {
      fireEvent.pointerUp(window);
      fireEvent.click(document.body);
    });
    expect(result.current.ready).toBe(true);

    act(() => {
      result.current.play('order');
    });
    expect(FakeAudioContext.made[0]?.notes).toBe(2);
  });

  it('is ready shortly after a press that ends without a click, such as a scroll', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useKitchenSound());
    act(() => {
      tap();
      fireEvent.pointerUp(window);
    });
    expect(result.current.ready).toBe(false);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.ready).toBe(true);
  });

  it('is ready at once after a key', () => {
    const { result } = renderHook(() => useKitchenSound());
    act(() => {
      fireEvent.keyDown(window, { key: 'Tab' });
    });
    expect(result.current.ready).toBe(true);
  });

  it('plays a different sound for a redeemed and a refused reward', () => {
    const { result } = renderHook(() => useKitchenSound());
    act(tap);
    const [context] = FakeAudioContext.made;
    const before = context?.notes ?? 0;
    act(() => {
      result.current.play('redeemed');
    });
    expect((context?.notes ?? 0) - before).toBe(3);
    act(() => {
      result.current.play('refused');
    });
    expect((context?.notes ?? 0) - before).toBe(5);
  });

  it('is ready at once when someone tapped before this screen showed', () => {
    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
    const { result } = renderHook(() => useKitchenSound());
    expect(result.current.ready).toBe(true);
  });

  it('turns on from its button with one chime, so staff hear it', () => {
    const { result } = renderHook(() => useKitchenSound());
    act(() => {
      result.current.turnOn();
    });
    expect(result.current.ready).toBe(true);
    expect(FakeAudioContext.made[0]?.notes).toBe(2);
  });

  it('remembers on this device that the kitchen turned it off', () => {
    const { result, unmount } = renderHook(() => useKitchenSound());
    act(() => {
      result.current.turnOn();
      result.current.turnOff();
    });
    expect(result.current.wanted).toBe(false);
    expect(window.localStorage.getItem(SOUND_STORAGE_KEY)).toBe('off');
    act(() => {
      result.current.play('order');
    });
    expect(FakeAudioContext.made[0]?.notes).toBe(2);
    unmount();
    expect(FakeAudioContext.made[0]?.closed).toBe(true);

    // A tap while it is off does not start the sound.
    const again = renderHook(() => useKitchenSound());
    expect(again.result.current.wanted).toBe(false);
    act(tap);
    expect(FakeAudioContext.made).toHaveLength(1);
    act(() => {
      again.result.current.turnOn();
    });
    expect(again.result.current.wanted).toBe(true);
    expect(window.localStorage.getItem(SOUND_STORAGE_KEY)).toBeNull();
  });
});
