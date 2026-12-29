// `zod/mini`: these two schemas are in the start chunk, and the full `zod` build adds some 70 kB to it.
import * as z from 'zod/mini';

import type { KeyValueStore } from '../save/ports';

export const SIGNED_IN_KEY = 'exospine.signedIn';
export const SIGN_OUT_PENDING_KEY = 'exospine.signOutPending';
export const SIGN_IN_STARTED_KEY = 'exospine.signInStarted';

const noteSchema = z.object({ email: z.nullable(z.string()), accountId: z.nullable(z.string()) });

/** Who this Device signed in as. Never synced, never in a Backup. */
export type SessionNote = z.infer<typeof noteSchema>;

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
    const parsed = z.safeParse(noteSchema, JSON.parse(text));
    return parsed.success ? parsed.data : null;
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
