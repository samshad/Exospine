/**
 * Every prefix a page's session part is stored under. A written list, not a registry filled by
 * `historySession`: Clear This Device must also reach the parts of lazy pages that never loaded.
 */
const HISTORY_SESSION_PREFIXES = [
  'entries-filter:',
  'overview-cash-flow:',
  'reports-ledger:',
  'reports-summary:',
  'reports-account-year:',
  'reports-category:',
  'reports-tax:',
  'reports-custom:',
  'calendar-day:',
  'entry-amount:',
  'page-place:',
] as const;

/** Set once another tab cleared the device: the pages still mounted must not write again. */
let sealed = false;

/** Empties every page's session part of this tab, under any history key. */
export function clearHistorySessions(): void {
  try {
    const store = window.sessionStorage;
    const keys = Array.from({ length: store.length }, (_, index) => store.key(index) ?? '');
    for (const key of keys) {
      if (HISTORY_SESSION_PREFIXES.some((prefix) => key.startsWith(prefix))) store.removeItem(key);
    }
  } catch {
    // A blocked store holds nothing.
  }
}

/** Empties them and refuses every later write until the page loads again. */
export function sealHistorySessions(): void {
  sealed = true;
  clearHistorySessions();
}

/** How one page saves its session part: the storage prefix, the shape check and the empty value. */
export interface HistorySessionShape<T> {
  readonly prefix: (typeof HISTORY_SESSION_PREFIXES)[number];
  readonly isValue: (value: unknown) => value is T;
  readonly empty: T;
  readonly isEmpty: (value: T) => boolean;
}

/**
 * Read and write a page's session part in this tab's session storage under a history key (ADR 0018).
 * Nothing saved, a bad shape or a blocked store reads as empty; an empty part is removed; a full or
 * blocked store is skipped, since the part only lives this session.
 */
export function historySession<T>({ prefix, isValue, empty, isEmpty }: HistorySessionShape<T>) {
  return {
    read: (key: string | null): T => {
      if (key === null) return empty;
      try {
        const text = window.sessionStorage.getItem(prefix + key);
        if (text === null) return empty;
        const parsed: unknown = JSON.parse(text);
        return isValue(parsed) ? parsed : empty;
      } catch {
        return empty;
      }
    },
    write: (key: string, value: T): void => {
      if (sealed) return;
      try {
        if (isEmpty(value)) window.sessionStorage.removeItem(prefix + key);
        else window.sessionStorage.setItem(prefix + key, JSON.stringify(value));
      } catch {
        // Losing a session part is harmless.
      }
    },
  };
}
