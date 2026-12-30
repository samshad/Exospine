/**
 * When a run is made: one at a time, at the normal times, and after `busy` not before the wait is
 * over. A wish during a run gives exactly one more pass.
 */

const VISIBLE_MS = 30_000;
const HIDDEN_MS = 5 * 60_000;
const FIRST_WAIT_MS = 1_000;
const LONGEST_WAIT_MS = 64_000;
/** The longest Drive is obeyed: a wrong Device clock must not stop Sync for a day. */
const LONGEST_ASKED_WAIT_MS = 60 * 60_000;

/** `busy`: Drive asks to come back later. `again`: one more pass is needed. */
export interface RunEnd {
  readonly again?: boolean;
  readonly busy?: { readonly retryAfterMs?: number };
}

export interface SyncTimer {
  /** A run now, or one more after the run under way; nothing during a `busy` wait. */
  readonly wish: () => void;
  readonly start: () => void;
  readonly stop: () => void;
}

const isHidden = (): boolean =>
  typeof document !== 'undefined' && document.visibilityState === 'hidden';

export function createSyncTimer(deps: {
  /** Never rejects. */
  run: () => Promise<RunEnd>;
  onOnline: (listener: () => void) => () => void;
}): SyncTimer {
  let stopped = false;
  // A function, so a stop during an await is not narrowed away.
  const isStopped = () => stopped;
  let running = false;
  let again = false;
  // A function, so that a wish during an await is not narrowed away.
  const wished = () => again;
  let wait = FIRST_WAIT_MS;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let next: ReturnType<typeof setTimeout> | null = null;
  const undo: (() => void)[] = [];

  async function go(): Promise<void> {
    running = true;
    do {
      again = false;
      const { busy, again: more } = await deps.run();
      if (isStopped()) break;
      if (!busy) {
        wait = FIRST_WAIT_MS;
        again ||= more === true;
        continue;
      }
      // Never sooner than the own wait: 0 would ask again at once, again and again.
      const asked = Math.max(wait, busy.retryAfterMs ?? 0);
      retry = setTimeout(
        () => {
          retry = null;
          wish();
        },
        Math.min(asked, LONGEST_ASKED_WAIT_MS),
      );
      wait = Math.min(wait * 2, LONGEST_WAIT_MS);
      break;
    } while (wished());
    running = false;
  }

  function wish(): void {
    if (stopped || retry !== null) return;
    if (running) again = true;
    else void go();
  }

  function schedule(): void {
    if (next !== null) clearTimeout(next);
    next = setTimeout(
      () => {
        // A run that takes longer than the time between two is not followed by another.
        if (!running) wish();
        schedule();
      },
      isHidden() ? HIDDEN_MS : VISIBLE_MS,
    );
  }

  return {
    wish,
    start() {
      if (stopped) return;
      undo.push(deps.onOnline(wish));
      if (typeof document !== 'undefined') {
        const seen = () => {
          schedule();
          if (!isHidden()) wish();
        };
        document.addEventListener('visibilitychange', seen);
        undo.push(() => {
          document.removeEventListener('visibilitychange', seen);
        });
      }
      schedule();
      wish();
    },
    stop() {
      stopped = true;
      if (retry !== null) clearTimeout(retry);
      if (next !== null) clearTimeout(next);
      for (const end of undo.splice(0)) end();
    },
  };
}
