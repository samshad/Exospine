import { guardEveryPress } from '@/shared/lib/second-press';
import { useEffect, useEffectEvent } from 'react';

import type { DiscardBlocker } from './use-discard-blocker';

/**
 * A question to discard that was asked while the first try was on its way: once the Save Tracker
 * keeps the save there is nothing to discard any more, so the editor leaves. `leaving` runs first.
 */
export function useLeaveWhileKept(
  kept: boolean,
  blocker: DiscardBlocker,
  leaving?: () => void,
): void {
  const leavesByItself = useEffectEvent(() => leaving?.());
  useEffect(() => {
    if (!kept || blocker.state !== 'blocked') return;
    leavesByItself();
    blocker.proceed();
    guardEveryPress();
  }, [kept, blocker]);
}
