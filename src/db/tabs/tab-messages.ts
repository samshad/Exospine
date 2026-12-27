export type TabMessage =
  | { type: 'active-here'; tabId: string }
  | { type: 'please-yield'; tabId: string }
  | { type: 'yielded'; tabId: string }
  | { type: 'who-is-active'; tabId: string };

export const LOCK_NAME = 'exospine-db';
export const CHANNEL_NAME = 'exospine-tabs';

/** 02 §5.2.5. */
export const TIMINGS = {
  /** Wait before a tab that gave up or lost its place reloads. */
  reloadGraceMs: 1000,
  /** The Active Tab announces itself this often. */
  announceWaitMs: 1000,
  /** A new Parked Tab checks the lock once this long after it starts. */
  firstCheckMs: 500,
  /** No announcement for this long means the Active Tab is gone. */
  silenceMs: 10_000,
  /** Pause between noticing silence and claiming the lock. */
  claimMs: 300,
  /** How long "Use here" waits for the old tab to finish before it takes the lock by force. */
  yieldWaitMs: 3000,
} as const;
