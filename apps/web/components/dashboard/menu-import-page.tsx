'use client';

import { tStaff } from '@tekmadev/abar-shared/copy/staff';
import type { ManagedRestaurant, MenuImportProgress } from '@tekmadev/abar-shared/schemas';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { textButtonVariants } from '@/components/ui/text-button';
import { track } from '@/lib/analytics/client';
import { cn } from '@/lib/cn';
import { followMenuImportAction, startMenuImportAction } from '@/lib/dashboard/import-actions';
import {
  addFiles,
  type ChosenFile,
  importFileName,
  importKind,
  isReading,
} from '@/lib/dashboard/import-flow';
import { sendFiles } from '@/lib/dashboard/import-upload';
import { menuAnswer } from '@/lib/dashboard/menu-flow';

import type { MenuLinks } from './dashboard-area';
import { ImportFiles } from './menu-import-files';
import { ImportDone, ImportFailed, ImportReading } from './menu-import-progress';
import { importFileProblemText, importStartProblemText } from './menu-words';

/** How often the page asks how it is going. */
const ASK_EVERY_MS = 2500;
/** Questions without an answer before the page says that it lost the connection. */
const MISSES = 3;

/** One try at sending some files: its import, and the files that arrived already. */
interface Attempt {
  id: string;
  sent: ReadonlySet<string>;
}
const newAttempt = (): Attempt => ({ id: crypto.randomUUID(), sent: new Set() });

export interface MenuImportPageProps {
  restaurant: ManagedRestaurant;
  links: MenuLinks;
  /** The import the address names (`?import=`), as it was when the page was drawn. */
  initial: MenuImportProgress | null;
}

/**
 * C2: an owner brings in the menu they have. They choose files, the browser sends them straight to
 * storage, and the page follows the reading until the draft is there to check. The import is in the
 * address, so loading the page again, or coming back to it, goes on where it was.
 */
export function MenuImportPage({ restaurant, links, initial }: MenuImportPageProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [files, setFiles] = useState<readonly ChosenFile[]>([]);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(newAttempt);
  /** How much is sent, 0 to 1, while it is being sent. */
  const [sending, setSending] = useState<number | null>(null);
  const stopRef = useRef<AbortController | null>(null);
  /** The import this page follows, and how it is doing: null until the first answer. */
  const [following, setFollowing] = useState(initial?.id ?? null);
  const [progress, setProgress] = useState(initial);
  const [offline, setOffline] = useState(false);

  const reading = following !== null && isReading(progress);
  const view =
    following === null
      ? sending === null
        ? 'choose'
        : 'sending'
      : progress === null || reading
        ? 'reading'
        : progress.status === 'failed'
          ? 'failed'
          : 'done';

  // The focus follows the page, so screen readers hear what it shows now.
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    rootRef.current?.querySelector<HTMLElement>('[data-import-focus]')?.focus();
  }, [view]);

  // A file that is half sent is lost with the page.
  const isSending = sending !== null;
  useEffect(() => {
    if (!isSending) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [isSending]);

  const { slug } = restaurant;
  useEffect(() => {
    if (following === null || !reading) return;
    let left = false;
    let misses = 0;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      const result = await menuAnswer(followMenuImportAction(following));
      if (left) return;
      if (result.ok) {
        misses = 0;
        setOffline(false);
        setProgress(result.progress);
        if (!isReading(result.progress)) trackEnd(slug, result.progress);
      } else if (result.error === 'unavailable') {
        misses += 1;
        if (misses >= MISSES) setOffline(true);
      } else {
        // Signed out, or an import that is gone: asking again changes nothing.
        setFollowing(null);
        setProblem(
          importStartProblemText(result.error === 'signed_out' ? 'signed_out' : 'invalid'),
        );
        return;
      }
      timer = setTimeout(() => void ask(), ASK_EVERY_MS);
    };
    void ask();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [following, reading, slug]);

  const setAddress = (importId: string | null) => {
    const next = new URLSearchParams(window.location.search);
    if (importId === null) next.delete('import');
    else next.set('import', importId);
    const search = next.toString();
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${search === '' ? '' : `?${search}`}`,
    );
  };

  const change = (next: readonly ChosenFile[]) => {
    setFiles(next);
    setProblem(null);
    // Other files are another import.
    setAttempt(newAttempt());
  };

  const add = (more: readonly File[]) => {
    const added = addFiles(files, more);
    setProblems([
      ...added.problems.map(importFileProblemText),
      ...(added.tooMany ? [importFileProblemText(null)] : []),
    ]);
    if (added.files.length !== files.length) change(added.files);
  };

  const start = async () => {
    const stop = new AbortController();
    stopRef.current = stop;
    setProblems([]);
    setProblem(null);
    setSending(0);
    const started = await menuAnswer(
      startMenuImportAction(
        restaurant.id,
        attempt.id,
        files.map(({ file, type }) => ({ name: importFileName(file), type })),
      ),
    );
    if (!started.ok) {
      setSending(null);
      setProblem(importStartProblemText(started.error));
      return;
    }
    const result = await sendFiles(files, started.uploads, {
      sent: attempt.sent,
      signal: stop.signal,
      onProgress: setSending,
    });
    setSending(null);
    if (result.failed !== null || stop.signal.aborted) {
      setAttempt({ ...attempt, sent: result.sent });
      if (!stop.signal.aborted && result.failed !== null) {
        setProblem(
          tStaff('menuImport.sending.failed', { name: importFileName(result.failed.file) }),
        );
      }
      return;
    }
    track('menu_import_started', {
      restaurant: restaurant.slug,
      files: files.length,
      kind: importKind(files),
    });
    setProgress(null);
    setOffline(false);
    setFollowing(attempt.id);
    setAddress(attempt.id);
  };

  /** Back to choosing files: the same ones to change, or none. */
  const startOver = (keep: boolean) => {
    setFollowing(null);
    setProgress(null);
    setProblems([]);
    change(keep ? files : []);
    setAddress(null);
  };

  return (
    <div ref={rootRef} className="flex max-w-3xl flex-col gap-6">
      <a
        href={`${links.list}${links.query}`}
        className={cn(
          textButtonVariants({ size: 'touch' }),
          '-mb-5 gap-1.5 self-start no-underline hover:underline',
        )}
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {tStaff('menuPage.editor.back')}
      </a>
      {view === 'choose' || view === 'sending' ? (
        <ImportFiles
          files={files}
          problems={problems}
          problem={problem}
          sending={sending}
          onAdd={add}
          onRemove={(id) => {
            setProblems([]);
            change(files.filter((file) => file.id !== id));
          }}
          onStart={() => void start()}
          onStop={() => {
            stopRef.current?.abort();
          }}
        />
      ) : null}
      {view === 'reading' ? <ImportReading progress={progress} offline={offline} /> : null}
      {view === 'done' && progress !== null ? (
        <ImportDone
          progress={progress}
          links={links}
          onAnother={() => {
            startOver(false);
          }}
        />
      ) : null}
      {view === 'failed' && progress !== null ? (
        <ImportFailed
          progress={progress}
          links={links}
          onRetried={() => {
            setProgress(null);
          }}
          onOther={() => {
            startOver(true);
          }}
        />
      ) : null}
    </div>
  );
}

function trackEnd(restaurant: string, progress: MenuImportProgress) {
  if (progress.status === 'failed') {
    track('menu_import_failed', { restaurant, reason: progress.error ?? 'unreadable' });
    return;
  }
  const count = (of: 'items' | 'needs_review') =>
    progress.menus.reduce((sum, menu) => sum + menu[of], 0);
  track('menu_import_finished', {
    restaurant,
    menus: progress.menus.length,
    dishes: count('items'),
    to_check: count('needs_review'),
  });
}
