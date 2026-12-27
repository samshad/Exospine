import { setTimeout as realSleep } from 'node:timers/promises';

import { afterAll, afterEach } from 'vitest';

/**
 * Sonner removes a dismissed toast on a plain `setTimeout` of TIME_BEFORE_UNMOUNT (200 ms in
 * sonner 2.x), and unmounting the Toaster does not clear it. If a test file ends within that
 * time, the timer fires after jsdom is torn down and React throws "window is not defined".
 * A toast in that state carries sonner's `data-removed="true"` attribute; check both after a
 * sonner upgrade.
 */
const SONNER_REMOVE_MS = 200;
const MARGIN_MS = 50;
const REMOVING = '[data-sonner-toast][data-removed="true"]';

/**
 * Holds the file's teardown until every toast removal seen at a test's end has had time to finish.
 * Call it after the hook that runs `cleanup()` is registered: hooks run in reverse, so this check
 * sees the DOM before cleanup empties it. `node:timers/promises` keeps the wait real under fake timers
 * (unless Vitest's `fakeNodeBuiltins` is turned on). Known gap: a Toaster unmounted mid-test hides its
 * toast before this check; the app's one Toaster lives in AppProviders, so tests do not do that.
 */
export function waitOutToastRemovals() {
  const removals: Promise<void>[] = [];
  afterEach(() => {
    if (typeof document === 'undefined') return;
    if (document.querySelector(REMOVING) !== null) {
      removals.push(realSleep(SONNER_REMOVE_MS + MARGIN_MS));
    }
  });
  afterAll(async () => {
    await Promise.all(removals);
  });
}
