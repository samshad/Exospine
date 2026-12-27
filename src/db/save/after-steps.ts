import { createEmitter } from '@/shared/lib/emitter';

/** What follows a saved change: the check that it was written, and what is written instead. */
export interface AfterStep {
  /**
   * The change is known not to be written: it counts as unsaved for the next start until the step
   * writes again, or ends while this tab goes on (the person was told here).
   */
  readonly notWritten: () => void;
  /** True once this tab hands over or stopped: a failed read is not waited for any more. */
  readonly ending: () => boolean;
  /** Resolves after `ms`, or at once when this tab hands over or stops; leaves no timer behind. */
  readonly wait: (ms: number) => Promise<void>;
}

export interface AfterSteps {
  run: <T>(work: (step: AfterStep) => Promise<T>) => Promise<T>;
  /** The step writes again: true when its change was counted, so that it is counted once. */
  release: (step: AfterStep) => boolean;
  /** How many changes are known not to be written. */
  count: () => number;
  /** Wakes the steps that wait, for one last try, and resolves when none is open. */
  finish: () => Promise<void>;
  anyOpen: () => boolean;
  /** True once no step is open, false after `ms`. Wakes and ends none; leaves no timer behind. */
  idle: (ms: number) => Promise<boolean>;
  /** From now on the next tab owns the count: it stays as it is. */
  stop: () => void;
  reset: () => void;
}

/** The open after-steps of one Save Tracker. `changed` runs when `count()` may have changed. */
export function createAfterSteps(changed: () => void): AfterSteps {
  const open = new Map<AfterStep, Promise<unknown>>();
  const missing = new Set<AfterStep>();
  const woken = createEmitter();
  let ending = false;
  let stopped = false;

  const wait = (ms: number): Promise<void> => {
    if (ending) return Promise.resolve();
    return new Promise((done) => {
      const end = () => {
        clearTimeout(timer);
        unsubscribe();
        done();
      };
      const timer = setTimeout(end, ms);
      const unsubscribe = woken.subscribe(end);
    });
  };

  const wake = () => {
    ending = true;
    woken.emit();
  };

  return {
    run(work) {
      const step: AfterStep = {
        notWritten: () => {
          if (stopped) return;
          missing.add(step);
          changed();
        },
        ending: () => ending,
        wait,
      };
      const done = work(step).finally(() => {
        open.delete(step);
        // At a handover nobody looks at this tab any more: the next start tells of it.
        if (!ending && missing.delete(step)) changed();
      });
      open.set(step, done);
      return done;
    },
    release: (step) => missing.delete(step),
    count: () => missing.size,
    async finish() {
      wake();
      // A step may start another one (a payment planned again).
      while (open.size > 0) await Promise.allSettled([...open.values()]);
    },
    anyOpen: () => open.size > 0,
    async idle(ms) {
      if (open.size === 0) return true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<false>((done) => {
        timer = setTimeout(() => {
          done(false);
        }, ms);
      });
      try {
        while (open.size > 0) {
          const ended = Promise.allSettled([...open.values()]).then(() => true);
          if (!(await Promise.race([ended, late]))) return false;
        }
        return true;
      } finally {
        clearTimeout(timer);
      }
    },
    stop() {
      stopped = true;
      wake();
    },
    reset() {
      missing.clear();
    },
  };
}
