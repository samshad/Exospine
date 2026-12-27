import { historySession } from '@/shared/lib/history-session';
import {
  EMPTY_SESSION,
  isEmptySession,
  isSession,
  type ListSession,
} from '@/shared/lib/list-session';

const store = historySession<ListSession>({
  prefix: 'entries-filter:',
  isValue: isSession,
  empty: EMPTY_SESSION,
  isEmpty: isEmptySession,
});

/** The session part saved for one history entry; empty when none or when storage fails. */
export const readSession = store.read;

/** Saves the session part for a history entry; an empty one removes it. A full or blocked store is skipped. */
export const writeSession = store.write;
