import { createEmitter } from '@/shared/lib/emitter';

import type { ChannelPort, LockHandle, LockPort } from '../save/ports';
import { LOCK_NAME, TIMINGS, type TabMessage } from './tab-messages';

export type OwnershipState = 'checking' | 'active' | 'parked' | 'lost';

export interface TabOwnership {
  start: () => Promise<'active' | 'parked'>;
  /** From a Parked Tab: ask the Active Tab to yield, then take the data here and reload. */
  useHere: () => Promise<void>;
  /** Active Tab: called when another tab asks for ownership; save, then let go. */
  onYieldRequested: (handler: () => Promise<void>) => void;
  /** Active Tab whose start failed: frees the data for another tab, without a reload. Close the client first. */
  letGo: () => void;
  getState: () => OwnershipState;
  subscribe: (listener: () => void) => () => void;
}

interface Deps {
  locks: LockPort;
  channel: ChannelPort;
  reload: () => void;
  tabId?: string;
}

export function createTabOwnership(deps: Deps): TabOwnership {
  const { locks, channel } = deps;
  const tabId = deps.tabId ?? crypto.randomUUID();
  const changed = createEmitter();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let state: OwnershipState = 'checking';
  let handle: LockHandle | null = null;
  let yieldHandler: (() => Promise<void>) | null = null;
  let yieldRequested = false;
  let yielding = false;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let silenceTimer: ReturnType<typeof setTimeout> | null = null;
  let heardActive = false;
  let leaving = false;

  // A function, so a change made during an await is not narrowed away.
  const isLeaving = () => leaving;
  const stateNow = (): OwnershipState => state;
  const postToTabs = (type: TabMessage['type']) => {
    channel.post({ type, tabId });
  };

  function setState(next: OwnershipState): void {
    if (state === next) return;
    state = next;
    changed.emit();
  }

  function runAfter(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timers.add(timer);
  }

  function stopTimers(): void {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    if (heartbeat !== null) clearInterval(heartbeat);
    if (silenceTimer !== null) clearTimeout(silenceTimer);
    heartbeat = null;
    silenceTimer = null;
  }

  /** This tab is done for now: stop everything and reload once the news has gone out. */
  function leave(next: OwnershipState): void {
    leaving = true;
    stopTimers();
    setState(next);
    runAfter(TIMINGS.reloadGraceMs, deps.reload);
  }

  async function claim(): Promise<void> {
    if (state !== 'parked' || leaving) return;
    const acquired = await locks.tryAcquire(LOCK_NAME);
    if (stateNow() !== 'parked' || isLeaving()) {
      acquired?.release();
      return;
    }
    if (acquired) {
      handle = acquired;
      leaving = true;
      deps.reload();
    } else {
      armSilence();
    }
  }

  function armSilence(): void {
    if (silenceTimer !== null) clearTimeout(silenceTimer);
    silenceTimer = setTimeout(() => {
      runAfter(TIMINGS.claimMs, () => void claim());
    }, TIMINGS.silenceMs);
  }

  function release(): void {
    handle?.release();
    handle = null;
    postToTabs('yielded');
  }

  async function yieldOwnership(): Promise<void> {
    if (state !== 'active' || yielding) return;
    yielding = true;
    try {
      await yieldHandler?.();
    } catch {
      // Whatever could not be saved is counted by the Save Tracker.
    }
    // The lock was taken while we were still saving; "Use here" already moved us on.
    if (stateNow() !== 'active') return;
    release();
    leave('parked');
  }

  function onMessage(message: TabMessage): void {
    if (message.tabId === tabId) return;
    if (state === 'active') {
      if (message.type === 'who-is-active') postToTabs('active-here');
      else if (message.type === 'please-yield') {
        if (yieldHandler) void yieldOwnership();
        else yieldRequested = true;
      }
    } else if (state === 'parked' && message.type === 'active-here' && !leaving) {
      heardActive = true;
      armSilence();
    }
  }

  function becomeActive(lock: LockHandle): void {
    handle = lock;
    setState('active');
    lock.onLost(() => {
      if (state === 'active') leave('lost');
    });
    postToTabs('active-here');
    heartbeat = setInterval(() => {
      postToTabs('active-here');
    }, TIMINGS.announceWaitMs);
  }

  function becomeParked(): void {
    setState('parked');
    postToTabs('who-is-active');
    armSilence();
    runAfter(TIMINGS.firstCheckMs, () => {
      if (!heardActive) void claim();
    });
  }

  return {
    async start() {
      channel.onMessage(onMessage);
      const lock = await locks.tryAcquire(LOCK_NAME);
      if (lock) {
        becomeActive(lock);
        return 'active';
      }
      becomeParked();
      return 'parked';
    },
    async useHere() {
      if (state !== 'parked' || leaving) return;
      leaving = true;
      stopTimers();
      const yielded = new Promise<void>((resolve) => {
        const stop = channel.onMessage((message) => {
          if (message.type !== 'yielded' || message.tabId === tabId) return;
          stop();
          resolve();
        });
        runAfter(TIMINGS.yieldWaitMs, () => {
          stop();
          resolve();
        });
      });
      postToTabs('please-yield');
      await yielded;
      try {
        handle = await locks.steal(LOCK_NAME);
      } catch (error) {
        leaving = false;
        armSilence();
        throw error;
      }
      deps.reload();
    },
    onYieldRequested(handler) {
      yieldHandler = handler;
      if (yieldRequested) {
        yieldRequested = false;
        void yieldOwnership();
      }
    },
    letGo() {
      // A tab that never got the lock, or lost it to "Use here", has nothing to free.
      if (state !== 'active') return;
      leaving = true;
      stopTimers();
      setState('parked');
      release();
    },
    getState: () => state,
    subscribe: changed.subscribe,
  };
}
