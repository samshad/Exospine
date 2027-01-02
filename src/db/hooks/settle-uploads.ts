/**
 * Settles the uploads of saved Entries: each is linked, or given up with a word to the person. A
 * file goes to the trash only after a read that worked shows neither row nor Delete Marker for its
 * id, and while no write that names it is kept.
 */
import { ATTACHMENT_FAILED_TEXT } from '@/domain/attachments/attachment-texts';
import type { Upload } from '@/domain/attachments/upload';
import type { EntryId } from '@/domain/entries/entry';
import { createEmitter } from '@/shared/lib/emitter';
import type { QueryClient } from '@tanstack/react-query';

import { attachmentsSettled } from '../repositories/attachments-repository';
import { RETRY_MS } from '../save/save-tracker';
import type { Database } from '../startup/start-database';
import { uploadsOf } from '../sync/attachment-uploads';
import { type Refusal, refusalOf, sendLink } from './late-link';
import { queryKeys } from './query-keys';
import { FIRST_WAIT_MS, readUntilItWorks } from './read-until-it-works';
import { isSendable } from './upload-row';
import type { LateLinkMessage, LateLinkView } from './use-late-link';

export interface Settling extends Pick<LateLinkView, 'dismiss'> {
  /** The same array until something changes. */
  messages(): readonly LateLinkMessage[];
  subscribe(listener: () => void): () => void;
}

function createSettling(database: Database, queryClient: QueryClient): Settling {
  const { client, tracker } = database;
  const store = uploadsOf(database);
  const changed = createEmitter();
  let messages: readonly LateLinkMessage[] = [];
  /** One settle at a time for each upload. */
  const busy = new Set<string>();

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

  /** Resolves once `done`, once the upload has left the store, or after `ms`. */
  function until(id: string, done: () => boolean, ms?: number): Promise<void> {
    return new Promise((resolve) => {
      const over = () => owned(id) === null || done();
      if (over()) {
        resolve();
        return;
      }
      const end = () => {
        clearTimeout(timer);
        fromStore();
        fromTracker();
        resolve();
      };
      const look = () => {
        if (over()) end();
      };
      const fromStore = store.subscribe(look);
      const fromTracker = tracker.subscribe(look);
      const timer = ms === undefined ? undefined : setTimeout(end, ms);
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

  async function settle(id: string): Promise<void> {
    let pause = FIRST_WAIT_MS;
    let sent = false;
    for (;;) {
      await until(id, () => free(id));
      const found = owned(id);
      if (!found) return;
      const { upload, entryId } = found;
      let calm = quiet(id);
      let decided = await isDecided(id);
      if (!decided) return;
      if (!decided.value && isSendable(upload)) {
        const link = await sendLink({
          database,
          queryClient,
          upload,
          entryId,
          allowed: () => !store.isReplacing() && owned(id) !== null,
          quiet: () => quiet(id),
        });
        if (!link) continue;
        sent = true;
        decided = await isDecided(id);
        if (!decided) return;
        if (!decided.value && link.failed) {
          await until(id, () => false, pause);
          pause = Math.min(pause * 2, RETRY_MS);
          continue;
        }
        calm = link.quiet;
      }
      if (decided.value) {
        if (sent) void queryClient.invalidateQueries({ queryKey: queryKeys.entries });
        if (finish(id, 'keep')) return;
        continue;
      }
      // Something waited or changed around the read: wait it out and read anew.
      if (!calm || !quiet(id)) {
        await until(id, () => quiet(id));
        continue;
      }
      let refusal: Refusal | undefined;
      if (isSendable(upload) || upload.cutOff) {
        refusal = (await read(id, () => refusalOf(client, entryId)))?.value;
        if (!refusal) return;
        if (!quiet(id)) continue;
      }
      // The Clear or Restore that broke it off went through after all.
      if (upload.cutOff && refusal?.stored === false) {
        if (finish(id, 'keep')) return;
        continue;
      }
      const text = isSendable(upload) ? refusal?.text : ATTACHMENT_FAILED_TEXT;
      if (finish(id, 'trash', text)) return;
    }
  }

  function look() {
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
