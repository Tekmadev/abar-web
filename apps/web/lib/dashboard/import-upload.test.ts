import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { addFiles } from './import-flow';
import { sendFiles } from './import-upload';

vi.mock('@/lib/env/public', () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' },
}));

/** Requests as they are made; a test says how each one goes. */
const requests: FakeRequest[] = [];
let onSend: (request: FakeRequest) => void;

class FakeRequest {
  upload: { onprogress: ((event: { loaded: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  address = '';
  headers: Record<string, string> = {};
  body: unknown = null;

  open(method: string, address: string) {
    this.address = `${method} ${address}`;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  abort() {
    this.onabort?.();
  }
  send(body: unknown) {
    this.body = body;
    requests.push(this);
    onSend(this);
  }
  answer(status: number) {
    this.status = status;
    this.onload?.();
  }
}

const files = addFiles(
  [],
  ['1.pdf', '2.jpg', '3.csv', '4.png'].map((name) => new File(['x'.repeat(100)], name)),
).files;
const addresses = files.map((_, index) => `https://storage.test/${String(index + 1)}`);
const onProgress = vi.fn();
const sendAll = (sent = new Set<string>(), stop = new AbortController()) =>
  sendFiles(files, addresses, { sent, signal: stop.signal, onProgress });

beforeEach(() => {
  vi.stubGlobal('XMLHttpRequest', FakeRequest);
  onSend = (request) => {
    queueMicrotask(() => {
      request.answer(200);
    });
  };
});
afterEach(() => {
  requests.length = 0;
  onProgress.mockReset();
  vi.unstubAllGlobals();
});

describe('sending the files of a menu', () => {
  it('puts each one at its address, and says how far it is', async () => {
    const { sent, failed } = await sendAll();
    expect(failed).toBeNull();
    expect(sent).toEqual(new Set(files.map(({ id }) => id)));
    expect(requests.map(({ address }) => address)).toEqual(addresses.map((at) => `PUT ${at}`));
    expect(requests[1]).toMatchObject({
      body: files[1]?.file,
      headers: {
        'content-type': 'image/jpeg',
        apikey: 'sb_publishable_test',
        'x-upsert': 'true',
      },
    });
    expect(onProgress.mock.calls[0]).toEqual([0]);
    expect(onProgress.mock.lastCall).toEqual([1]);
  });

  it('sends three at a time', async () => {
    onSend = () => undefined;
    const done = sendAll();
    expect(requests).toHaveLength(3);
    requests[0]?.upload.onprogress?.({ loaded: 50 });
    expect(onProgress).toHaveBeenLastCalledWith(0.125);
    // What goes over the line is a little more than the file.
    requests[0]?.upload.onprogress?.({ loaded: 130 });
    expect(onProgress).toHaveBeenLastCalledWith(0.25);
    requests[0]?.answer(200);
    await vi.waitFor(() => {
      expect(requests).toHaveLength(4);
    });
    for (const request of requests.slice(1)) request.answer(200);
    await expect(done).resolves.toMatchObject({ failed: null });
  });

  it('tries a file once more by itself', async () => {
    let broken = true;
    onSend = (request) => {
      queueMicrotask(() => {
        if (request.address.endsWith('/2') && broken) {
          broken = false;
          request.onerror?.();
        } else request.answer(200);
      });
    };
    await expect(sendAll()).resolves.toMatchObject({ failed: null });
    expect(requests).toHaveLength(5);
  });

  it('says which file did not arrive, and sends only the others the next time', async () => {
    onSend = (request) => {
      queueMicrotask(() => {
        request.answer(request.address.endsWith('/1') ? 500 : 200);
      });
    };
    const first = await sendAll();
    expect(first.failed).toBe(files[0]);
    expect(first.sent.has(files[0]?.id ?? '')).toBe(false);
    expect(first.sent.has(files[1]?.id ?? '')).toBe(true);
    requests.length = 0;
    onSend = (request) => {
      queueMicrotask(() => {
        request.answer(200);
      });
    };
    await expect(sendAll(new Set(first.sent))).resolves.toMatchObject({ failed: null });
    expect(requests).toHaveLength(files.length - first.sent.size);
    expect(requests[0]?.address).toBe('PUT https://storage.test/1');
  });

  it('stops when the owner does', async () => {
    onSend = () => undefined;
    const stop = new AbortController();
    const done = sendAll(new Set(), stop);
    stop.abort();
    const { sent } = await done;
    expect(sent.size).toBe(0);
    expect(requests).toHaveLength(3);
    // Nor does it start once it was stopped.
    await sendAll(new Set(), stop);
    expect(requests).toHaveLength(3);
  });
});
