import type { AnalyticsEventName, AnalyticsEvents } from './events';

/** The small part of the PostHog client Abar uses, so tests can provide a fake. */
export interface AnalyticsSink {
  capture: (event: string, properties?: Record<string, unknown>) => void;
  register: (properties: Record<string, unknown>) => void;
}

type QueuedCall = (sink: AnalyticsSink) => void;

const MAX_QUEUE = 50;

/**
 * Buffers events until the analytics library has loaded (it loads lazily, after the page is
 * interactive), then replays them. When analytics is off, calls are dropped.
 */
export class AnalyticsQueue {
  private sink: AnalyticsSink | undefined;
  private queue: QueuedCall[] = [];
  private disabled = false;

  attach(sink: AnalyticsSink): void {
    this.sink = sink;
    const pending = this.queue;
    this.queue = [];
    for (const call of pending) call(sink);
  }

  /** Analytics is not configured or the user opted out: drop everything from now on. */
  disable(): void {
    this.disabled = true;
    this.queue = [];
  }

  get pending(): number {
    return this.queue.length;
  }

  private run(call: QueuedCall): void {
    if (this.disabled) return;
    if (this.sink) {
      call(this.sink);
      return;
    }
    if (this.queue.length >= MAX_QUEUE) this.queue.shift();
    this.queue.push(call);
  }

  track<E extends AnalyticsEventName>(event: E, properties: AnalyticsEvents[E]): void {
    this.run((sink) => {
      sink.capture(event, properties);
    });
  }

  register(properties: Record<string, string>): void {
    this.run((sink) => {
      sink.register(properties);
    });
  }
}

export const analytics = new AnalyticsQueue();

/** Record a product event. Safe to call before analytics has loaded, or when it is off. */
export function track<E extends AnalyticsEventName>(
  event: E,
  properties: AnalyticsEvents[E],
): void {
  analytics.track(event, properties);
}
