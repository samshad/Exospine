import { isRecord, isText, nullable } from '../repositories/json-guards';
import type { KeyValueStore } from '../save/ports';

export const SIGNED_IN_KEY = 'exospine.signedIn';
export const SIGN_OUT_PENDING_KEY = 'exospine.signOutPending';
export const SIGN_IN_STARTED_KEY = 'exospine.signInStarted';

/** Who this Device signed in as. Never synced, never in a Backup. */
export interface SessionNote {
  email: string | null;
  accountId: string | null;
}

const isTextOrNull = nullable(isText);

function readNoteValue(value: unknown): SessionNote | null {
  if (!isRecord(value)) return null;
  const { email, accountId } = value;
  return isTextOrNull(email) && isTextOrNull(accountId) ? { email, accountId } : null;
}

/** One stored value, kept in memory instead when the browser's storage does not take it. */
function createCell(storage: KeyValueStore, key: string) {
  let held: string | null | undefined;
  return {
    get: () => (held === undefined ? storage.get(key) : held),
    set(value: string | null): void {
      if (value === null) storage.remove(key);
      else storage.set(key, value);
      held = storage.get(key) === value ? undefined : value;
    },
  };
}

function createMark(storage: KeyValueStore, key: string) {
  const cell = createCell(storage, key);
  return {
    isSet: () => cell.get() !== null,
    set: () => {
      cell.set('1');
    },
    clear: () => {
      cell.set(null);
    },
  };
}

/** An unreadable note counts as none. */
function parseNote(text: string | null): SessionNote | null {
  if (text === null) return null;
  try {
    return readNoteValue(JSON.parse(text));
  } catch {
    return null;
  }
}

export function createSessionMemory(storage: KeyValueStore) {
  const note = createCell(storage, SIGNED_IN_KEY);
  return {
    readNote: () => parseNote(note.get()),
    writeNote: (next: SessionNote) => {
      note.set(JSON.stringify(next));
    },
    removeNote: () => {
      note.set(null);
    },
    signOutPending: createMark(storage, SIGN_OUT_PENDING_KEY),
    signInStarted: createMark(storage, SIGN_IN_STARTED_KEY),
  };
}
