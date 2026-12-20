import { MENU_IMPORT_MEDIA_TYPES } from '@tekmadev/abar-shared/menu-limits';

import { publicEnv } from '@/lib/env/public';

import type { ChosenFile } from './import-flow';

/** Sends the files of a menu from the browser straight to storage, and says how far it is. */

const AT_ONCE = 3;

/** One file to its address. XMLHttpRequest, because `fetch` does not say how much was sent. */
function send(
  { file, type }: ChosenFile,
  address: string,
  signal: AbortSignal,
  onSent: (bytes: number) => void,
): Promise<boolean> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    const stop = () => {
      request.abort();
    };
    const end = (ok: boolean) => {
      signal.removeEventListener('abort', stop);
      resolve(ok);
    };
    request.upload.onprogress = (event) => {
      onSent(Math.min(event.loaded, file.size));
    };
    request.onload = () => {
      end(request.status >= 200 && request.status < 300);
    };
    request.onerror = () => {
      end(false);
    };
    request.onabort = () => {
      end(false);
    };
    request.open('PUT', address);
    request.setRequestHeader('content-type', MENU_IMPORT_MEDIA_TYPES[type]);
    request.setRequestHeader('apikey', publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '');
    // A second try writes over what the first one sent.
    request.setRequestHeader('x-upsert', 'true');
    signal.addEventListener('abort', stop);
    if (signal.aborted) end(false);
    else request.send(file);
  });
}

export interface SendResult {
  /** The files that arrived, by id, so that another try sends only the others. */
  sent: ReadonlySet<string>;
  /** The first file that did not arrive, or null when all did. */
  failed: ChosenFile | null;
}

export async function sendFiles(
  files: readonly ChosenFile[],
  addresses: readonly string[],
  options: {
    /** Files that arrived in an earlier try. */
    sent: ReadonlySet<string>;
    signal: AbortSignal;
    /** 0 to 1, by size. */
    onProgress: (share: number) => void;
  },
): Promise<SendResult> {
  const sent = new Set(options.sent);
  const bytes = new Map(files.map(({ id, file }) => [id, sent.has(id) ? file.size : 0]));
  const total = Math.max(
    1,
    files.reduce((sum, { file }) => sum + file.size, 0),
  );
  const report = () => {
    options.onProgress([...bytes.values()].reduce((sum, each) => sum + each, 0) / total);
  };
  const waiting = files
    .map((chosen, index) => ({ chosen, address: addresses[index] ?? '' }))
    .filter(({ chosen }) => !sent.has(chosen.id));
  let failed: ChosenFile | null = null;
  report();

  const work = async () => {
    for (let next = waiting.shift(); next !== undefined; next = waiting.shift()) {
      const { chosen, address } = next;
      const onSent = (count: number) => {
        bytes.set(chosen.id, count);
        report();
      };
      // Once more by itself: a phone changes from Wi-Fi to its own network in the middle of it.
      const ok =
        (await send(chosen, address, options.signal, onSent)) ||
        (!options.signal.aborted && (await send(chosen, address, options.signal, onSent)));
      if (ok) {
        sent.add(chosen.id);
        onSent(chosen.file.size);
        continue;
      }
      onSent(0);
      failed ??= chosen;
      // The others can wait for another try too.
      waiting.length = 0;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return { sent, failed };
}
