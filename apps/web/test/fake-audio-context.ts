/** A stand-in for Web Audio: starts suspended, as a browser keeps it until a tap, and counts notes. */
export class FakeAudioContext extends EventTarget {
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
