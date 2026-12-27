import { deviceNow } from '@/shared/lib/device-clock';

import type { AfterSteps } from './after-steps';

interface Saves {
  readonly flush: () => Promise<boolean>;
  readonly steps: Pick<AfterSteps, 'anyOpen' | 'idle'>;
  /** True while a change waits to be saved. */
  readonly waiting: () => boolean;
}

/** `SaveTracker.settle`: saves and waits in turns, `ms` being all the waiting on after-steps. */
export async function settle(ms: number, { flush, steps, waiting }: Saves): Promise<boolean> {
  let left = ms;
  for (;;) {
    if (!(await flush())) return false;
    if (steps.anyOpen()) {
      const from = deviceNow();
      if (!(await steps.idle(left))) return false;
      // A clock that is set back must not make the limit longer.
      left -= Math.max(0, deviceNow() - from);
    } else if (!waiting()) return true;
  }
}
