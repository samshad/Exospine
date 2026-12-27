import { IDLE_BLOCKER } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { useDiscardDialog, type DiscardBlocker } from '../use-discard-blocker';

function blocked() {
  return {
    state: 'blocked',
    reset: vi.fn(),
    proceed: vi.fn(),
    location: { pathname: '/', search: '', hash: '', state: null, key: 'k' },
  } satisfies DiscardBlocker;
}

describe('useDiscardDialog', () => {
  it('is open only while the router has blocked a leave', () => {
    const idle: DiscardBlocker = IDLE_BLOCKER;
    expect(useDiscardDialog(idle, false, { current: false }).open).toBe(false);
    expect(useDiscardDialog(blocked(), false, { current: false }).open).toBe(true);
  });

  it('keepEditing resets the blocker and discard proceeds', () => {
    const blocker = blocked();
    const dialog = useDiscardDialog(blocker, false, { current: false });
    dialog.keepEditing();
    expect(blocker.reset).toHaveBeenCalledOnce();
    dialog.discard();
    expect(blocker.proceed).toHaveBeenCalledOnce();
  });

  it('discard waits while a save is in flight', () => {
    const blocker = blocked();
    useDiscardDialog(blocker, true, { current: true }).discard();
    expect(blocker.proceed).not.toHaveBeenCalled();
  });

  it('does nothing when no leave is blocked', () => {
    const dialog = useDiscardDialog(IDLE_BLOCKER, false, { current: false });
    expect(() => {
      dialog.keepEditing();
      dialog.discard();
    }).not.toThrow();
  });
});
