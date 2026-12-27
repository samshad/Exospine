import { useDiscardBlocker, useDiscardDialog } from '@/shared/hooks/use-discard-blocker';
import { useLayoutEffect, useRef } from 'react';
import type { BlockerFunction } from 'react-router';

import { DiscardDialog } from './DiscardDialog';

/**
 * Asks before leaving a reorder with a new order that Done hasn't saved. `message` is the screen's
 * own text (#219). Focus goes back to what had it when the leave was blocked.
 */
export function UnsavedOrderGuard({
  shouldBlock,
  saving,
  message,
}: {
  /** True while the shown order differs from the saved one. It gets the leave, so a screen can let some addresses through. */
  shouldBlock: BlockerFunction;
  /** The order save is in flight: Discard waits for it. */
  saving: boolean;
  message: string;
}) {
  const blocker = useDiscardBlocker(shouldBlock);
  const dialog = useDiscardDialog(blocker, saving, { current: saving });
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (blocker.state === 'blocked' && document.activeElement instanceof HTMLElement) {
      opener.current = document.activeElement;
    }
  }, [blocker.state]);
  return (
    <DiscardDialog {...dialog} returnFocus={() => opener.current?.focus()} message={message} />
  );
}
