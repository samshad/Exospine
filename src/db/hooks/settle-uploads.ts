/**
 * Settles the uploads of saved Entries: each is linked, or given up with a word to the person. A
 * file goes to the trash only after a read that worked shows neither row nor Delete Marker for its
 * id, and while no write that names it is kept.
 */
import {
  ATTACHMENT_CHANGE_NOT_SAVED_TEXT,
  ATTACHMENT_FAILED_TEXT,
} from '@/domain/attachments/attachment-texts';
import type { Upload } from '@/domain/attachments/upload';
import type { EntryId } from '@/domain/entries/entry';
import { createEmitter } from '@/shared/lib/emitter';
import type { QueryClient } from '@tanstack/react-query';

import { attachmentsSettled } from '../repositories/attachments-repository';
import { RETRY_MS } from '../save/save-tracker';
import type { Database } from '../startup/start-database';
import { uploadsOf } from '../sync/attachment-uploads';
import { isOtherWriteUnderWay, type Refusal, refusalOf, sendLink } from './late-link';
import { queryKeys } from './query-keys';
import { FIRST_WAIT_MS, readUntilItWorks } from './read-until-it-works';
import { isSendable } from './upload-row';
import type { LateLinkMessage, LateLinkView } from './use-late-link';

export interface Settling extends Pick<LateLinkView, 'dismiss'> {
  /** The same array until something changes. */
  messages(): readonly LateLinkMessage[];
  subscribe(listener: () => void): () => void;
}

/** What to wait for before the next round; null once the upload is settled. */
type Next = (() => Promise<void>) | null;

interface Progress {
  pause: number;
  sent: boolean;
}

function createSettling(database: Database, queryClient: QueryClient): Settling {
  const { client, tracker } = database;
  const store = uploadsOf(database);
  const changed = createEmitter();
  let messages: readonly LateLinkMessage[] = [];
  /** One settle at a time for each upload. */
  const busy = new Set<string>();
  /** Ends when the turn last asked for is given back. */
  let turns = Promise.resolve();

  /** One turn for all uploads, so that their links never count against each other. */
  function takeTurn(): Promise<() => void> {
    let release = (): void => undefined;
    const mine = new Promise<void>((resolve) => {
      release = resolve;
    });
    const before = turns;
    turns = before.then(() => mine);
    return before.then(() => release);
  }

  function show(next: readonly LateLinkMessage[]) {
    messages = next;
    changed.emit();
  }

  /** The upload, while it is in the store and belongs to a saved Entry. */
  function owned(id: string): { upload: Upload; entryId: EntryId } | null {
    const upload = store.getUploads().find((one) => one.id === id);
    return upload?.owner.kind === 'entry' ? { upload, entryId: upload.owner.entryId } : null;
  }

  /** No replacing write and no save that names this upload is under way. */
  const free = (id: string) => !store.isReplacing() && !store.isClaimed(id);
  /** And nothing waits to be saved: a kept save may still name it, and store its Entry. */
  const quiet = (id: string) => free(id) && tracker.getState().unsavedCount === 0;

  /** And no other write is under way: one that has read its rows must not be overtaken. */
  const alone = (id: string) => quiet(id) && !isOtherWriteUnderWay(queryClient);

  /** Resolves once `done`, once the upload has left the store, or after `ms`. */
  function until(id: string, done: () => boolean, ms?: number): Promise<void> {
    return new Promise((resolve) => {
      const offs: (() => void)[] = [];
      const end = () => {
        for (const off of offs.splice(0)) off();
        resolve();
      };
      const look = () => {
        if (owned(id) === null || done()) end();
      };
      offs.push(
        store.subscribe(look),
        tracker.subscribe(look),
        queryClient.getMutationCache().subscribe(look),
      );
      if (ms !== undefined) {
        const timer = setTimeout(end, ms);
        offs.push(() => {
          clearTimeout(timer);
        });
      }
      // Looked at only after subscribing, so that no change is missed.
      look();
    });
  }

  /** Reads until it works; undefined once the upload has left the store. */
  async function read<T>(id: string, query: () => Promise<T>): Promise<{ value: T } | undefined> {
    const got: { value: T }[] = [];
    await readUntilItWorks(
      async () => {
        got.push({ value: await query() });
      },
      () => owned(id) !== null,
    );
    return owned(id) === null ? undefined : got[0];
  }

  const isDecided = (id: string) =>
    read(id, async () => (await attachmentsSettled(client, [id])).has(id));

  /** Takes it off the store; false when the store did not let go, so all is looked at again. */
  function finish(id: string, file: 'keep' | 'trash', text?: string): boolean {
    store.finish(id, file);
    if (owned(id) !== null) return false;
    if (text !== undefined) show([...messages, { id, text }]);
    return true;
  }

  /** One look at an upload, in its turn. It waits for no change: it says what to wait for. */
  async function round(id: string, progress: Progress): Promise<Next> {
    const found = owned(id);
    if (!found) return null;
    const untilFree = () => until(id, () => free(id));
    const untilQuiet = () => until(id, () => quiet(id));
    if (!free(id)) return untilFree;
    const { upload, entryId } = found;
    // A link is sent only while quiet, so only an upload without one has to look back.
    const calm = isSendable(upload) || quiet(id);
    let decided = await isDecided(id);
    if (!decided) return null;
    if (!decided.value && isSendable(upload)) {
      const link = await sendLink({
        database,
        queryClient,
        upload,
        entryId,
        allowed: () => owned(id) !== null && alone(id),
      });
      if (!link) return () => until(id, () => alone(id));
      progress.sent = true;
      decided = await isDecided(id);
      if (!decided) return null;
      if (!decided.value && link.failed) {
        const { pause } = progress;
        progress.pause = Math.min(pause * 2, RETRY_MS);
        return () => until(id, () => false, pause);
      }
    }
    if (decided.value) {
      if (progress.sent) void queryClient.invalidateQueries({ queryKey: queryKeys.entries });
      return finish(id, 'keep') ? null : untilFree;
    }
    // Something waited or changed around the read: wait it out and read anew.
    if (!calm || !quiet(id)) return untilQuiet;
    let refusal: Refusal | undefined;
    if (isSendable(upload) || upload.cutOff) {
      refusal = (await read(id, () => refusalOf(client, entryId)))?.value;
      if (!refusal) return null;
      if (!quiet(id)) return untilQuiet;
    }
    // The Clear or Restore that broke it off went through after all.
    if (upload.cutOff && refusal?.stored === false) {
      return finish(id, 'keep') ? null : untilFree;
    }
    const text = isSendable(upload) ? refusal?.text : ATTACHMENT_FAILED_TEXT;
    return finish(id, 'trash', text) ? null : untilFree;
  }

  async function settle(id: string): Promise<void> {
    const progress: Progress = { pause: FIRST_WAIT_MS, sent: false };
    let next: Next = () => until(id, () => free(id));
    while (next) {
      await next();
      const release = await takeTurn();
      try {
        next = await round(id, progress);
      } finally {
        release();
      }
    }
  }

  function look() {
    const untold = store.takeUntold();
    if (untold.length > 0) {
      const text = ATTACHMENT_CHANGE_NOT_SAVED_TEXT;
      show([...messages, ...untold.map((id) => ({ id, text }))]);
    }
    for (const { id, owner, state } of store.getUploads()) {
      const ended = state.kind === 'done' || state.kind === 'failed';
      if (owner.kind !== 'entry' || !ended || busy.has(id)) continue;
      busy.add(id);
      void settle(id)
        .finally(() => busy.delete(id))
        .catch(() => undefined);
    }
  }

  store.subscribe(look);
  look();

  return {
    messages: () => messages,
    subscribe: changed.subscribe,
    dismiss(id) {
      show(messages.filter((message) => message.id !== id));
    },
  };
}

const settlings = new WeakMap<Database, Settling>();

/** The one settling of this `Database`; making it starts it. */
export function settlingOf(database: Database, queryClient: QueryClient): Settling {
  let settling = settlings.get(database);
  if (!settling) {
    settling = createSettling(database, queryClient);
    settlings.set(database, settling);
  }
  return settling;
}
