/** @vitest-environment node */
import { describe, expect, it, vi } from 'vitest';

import { AnalyticsQueue } from './client';

function fakeSink() {
  return { capture: vi.fn(), register: vi.fn() };
}

describe('AnalyticsQueue', () => {
  it('buffers events until a sink attaches, then replays them in order', () => {
    const queue = new AnalyticsQueue();
    queue.register({ area: 'diner' });
    queue.track('dev_gallery_theme_changed', { theme: 'verde' });
    expect(queue.pending).toBe(2);

    const sink = fakeSink();
    queue.attach(sink);
    expect(sink.register).toHaveBeenCalledWith({ area: 'diner' });
    expect(sink.capture).toHaveBeenCalledWith('dev_gallery_theme_changed', { theme: 'verde' });
    expect(queue.pending).toBe(0);
  });

  it('sends straight to the sink once attached', () => {
    const queue = new AnalyticsQueue();
    const sink = fakeSink();
    queue.attach(sink);
    queue.track('dev_gallery_theme_changed', { theme: 'noir' });
    expect(sink.capture).toHaveBeenCalledTimes(1);
  });

  it('drops everything when disabled', () => {
    const queue = new AnalyticsQueue();
    queue.track('dev_gallery_theme_changed', { theme: 'noir' });
    queue.disable();
    queue.track('dev_gallery_theme_changed', { theme: 'petal' });
    const sink = fakeSink();
    queue.attach(sink);
    expect(queue.pending).toBe(0);
    expect(sink.capture).not.toHaveBeenCalled();
  });

  it('keeps only the most recent events while waiting', () => {
    const queue = new AnalyticsQueue();
    for (let index = 0; index < 60; index++)
      queue.track('dev_gallery_theme_changed', { theme: String(index) });
    expect(queue.pending).toBe(50);
    const sink = fakeSink();
    queue.attach(sink);
    expect(sink.capture).toHaveBeenNthCalledWith(1, 'dev_gallery_theme_changed', { theme: '10' });
  });
});
