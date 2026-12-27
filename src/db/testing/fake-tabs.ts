import type { ChannelPort, LockHandle, LockPort } from '../save/ports';
import type { TabMessage } from '../tabs/tab-messages';
import type { OwnershipState, TabOwnership } from '../tabs/tab-ownership';

/** One browser's worth of locks and tab-to-tab messages, shared by every fake tab. Tests only. */
export function createFakeBrowser() {
  let holder: { lost: (() => void)[]; handle: LockHandle } | null = null;
  const channels = new Set<{ listeners: Set<(m: TabMessage) => void>; muted: boolean }>();

  function take(): LockHandle {
    const mine: { lost: (() => void)[]; handle: LockHandle } = {
      lost: [],
      handle: {
        release: () => {
          if (holder === mine) holder = null;
        },
        onLost: (listener) => mine.lost.push(listener),
      },
    };
    holder = mine;
    return mine.handle;
  }

  const lockPort = (): LockPort => ({
    tryAcquire: () => Promise.resolve(holder ? null : take()),
    steal: () => {
      const previous = holder;
      const handle = take();
      for (const listener of previous?.lost ?? []) listener();
      return Promise.resolve(handle);
    },
  });

  const channelPort = (): ChannelPort => {
    const mine = { listeners: new Set<(m: TabMessage) => void>(), muted: false };
    channels.add(mine);
    return {
      post: (message) => {
        if (mine.muted) return;
        for (const other of channels) {
          if (other !== mine) for (const listener of other.listeners) listener(message);
        }
      },
      onMessage(listener) {
        mine.listeners.add(listener);
        return () => {
          mine.listeners.delete(listener);
        };
      },
      close: () => {
        channels.delete(mine);
      },
    };
  };

  return {
    lockPort,
    channelPort,
    /** The Active Tab dies or its page unloads: the lock is freed and every tab so far goes quiet. */
    crashHolder: () => {
      holder = null;
      for (const channel of channels) channel.muted = true;
    },
  };
}

/** A tab ownership that is already decided, for tests that are not about tabs. */
export function fixedOwnership(result: 'active' | 'parked' = 'active'): TabOwnership {
  const state: OwnershipState = result;
  return {
    start: () => Promise.resolve(result),
    useHere: () => Promise.resolve(),
    onYieldRequested: () => undefined,
    letGo: () => undefined,
    getState: () => state,
    subscribe: () => () => undefined,
  };
}
