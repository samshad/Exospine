/**
 * The picked files on their way to the person's Drive. An upload lives longer than the editor that
 * picked it, so there is one store for each `Database`, kept at module level and not in a component.
 */
import type { Upload, UploadFault } from '@/domain/attachments/upload';
import { utcMillis } from '@/domain/dates/instant';
import type { EntryId } from '@/domain/entries/entry';
import { deviceNow } from '@/shared/lib/device-clock';
import { createEmitter } from '@/shared/lib/emitter';
import { newId } from '@/shared/lib/new-id';

import { signedInAccount } from '../session/session-state';
import { type DataWatcher, watchData } from '../snapshot/data-watch';
import type { Database } from '../startup/start-database';
import { createOwnership, type UploadClaim } from './attachment-ownership';
import { type Sending, sendUpload, trashUpload, type UploadItem } from './attachment-sending';

const SENDING_AT_ONCE = 2;

export type { UploadClaim };

export interface PickedFile {
  readonly name: string;
  readonly mediaType: string;
  readonly blob: Blob;
}

export interface AttachmentUploads {
  /** The same array until something changes. */
  getUploads(): readonly Upload[];
  subscribe(listener: () => void): () => void;
  /** The files are already checked and named by the caller. */
  add(files: readonly PickedFile[]): readonly Upload[];
  retry(id: string): void;
  /** Only a file that no save names. */
  discard(id: string): void;
  /** A lease: while one is out, the uploads are kept. Returns the way to give it back. */
  hold(ids: readonly string[]): () => void;
  claim(ids: readonly string[], entryId: EntryId): UploadClaim;
  /** True while a save that names it has not ended. */
  isClaimed(id: string): boolean;
  /** For a stored Entry's upload: the caller has read what became of it. Nothing while claimed. */
  finish(id: string, file: 'keep' | 'trash'): void;
  /** A write that replaces all rows is under way: link nothing until it is known how it ended. */
  isReplacing(): boolean;
}

const underWay = ({ upload }: UploadItem) =>
  upload.state.kind === 'waiting' || upload.state.kind === 'sending';

function createUploads(database: Database): AttachmentUploads {
  const items = new Map<string, UploadItem>();
  const changed = createEmitter();
  let snapshot: readonly Upload[] | null = [];
  let dirty = false;
  let listening = false;
  let stopped = false;
  /** Replacing writes under way, and how many were ever sent. */
  let replacing = 0;
  let replacements = 0;
  /** Gives up the trash calls under way: one can still wait for its token. */
  let trashes = new AbortController();
  let lastCreated = 0;
  let lines = 0;
  let knownAccount: string | null = null;

  const account = () => signedInAccount(database.session.getState()) ?? null;
  const erased = () => database.sync.getStatus().notices.some(({ kind }) => kind === 'erased');

  function touch() {
    snapshot = null;
    dirty = true;
  }
  function change(item: UploadItem, patch: Partial<Upload>) {
    item.upload = { ...item.upload, ...patch };
    touch();
  }
  function abort(item: UploadItem) {
    item.attempt?.abort();
    item.attempt = null;
  }
  function fail(item: UploadItem, fault: UploadFault) {
    abort(item);
    change(item, { state: { kind: 'failed', fault } });
  }
  function failUnderWay(fault: UploadFault) {
    for (const item of items.values()) if (underWay(item)) fail(item, fault);
  }

  function pump() {
    if (!listening || stopped || replacing > 0) return;
    const all = [...items.values()];
    const waiting = all
      .filter(({ upload }) => upload.state.kind === 'waiting')
      .sort((a, b) => a.line - b.line);
    if (waiting.length === 0) return;
    if (erased()) {
      for (const item of waiting) fail(item, 'failed');
      return;
    }
    let free = SENDING_AT_ONCE - all.filter(({ upload }) => upload.state.kind === 'sending').length;
    for (const item of waiting) {
      if (free <= 0) return;
      const noted = account();
      if (!noted) {
        fail(item, 'signed-out');
        continue;
      }
      free -= 1;
      // Another account than the id was made under: that file is left alone.
      if (item.account !== noted) change(item, { driveFileId: null });
      change(item, { state: { kind: 'sending' } });
      item.attempt = new AbortController();
      item.running = sendUpload(sending, item, item.attempt, noted);
    }
  }

  function commit() {
    pump();
    if (!dirty) return;
    dirty = false;
    changed.emit();
  }

  const sending: Sending = {
    database,
    account,
    current: (item, attempt) => items.get(item.upload.id) === item && item.attempt === attempt,
    change,
    fail,
    commit,
  };

  function remove(item: UploadItem) {
    clearTimeout(item.lapse);
    abort(item);
    items.delete(item.upload.id);
    touch();
  }

  /** Takes it off the list; `trash` asks for its file to go too, if that is still safe then. */
  function drop(item: UploadItem, trash: boolean) {
    const since = replacements;
    const { signal } = trashes;
    const safe = replacing === 0 && !item.upload.cutOff;
    remove(item);
    commit();
    if (!trash || !safe) return;
    void trashUpload(
      sending,
      item,
      () => !stopped && replacements === since && account() === item.account,
      signal,
    );
  }

  function discard(id: string) {
    const item = items.get(id);
    if (item?.upload.owner.kind === 'editor' && item.claims === 0) drop(item, true);
  }

  function emptyStore() {
    for (const item of [...items.values()]) remove(item);
  }

  const watcher: DataWatcher = {
    replacing() {
      replacing += 1;
      replacements += 1;
      trashes.abort();
      trashes = new AbortController();
      for (const item of items.values()) abort(item);
    },
    replaced(written) {
      replacing -= 1;
      if (written) emptyStore();
      else {
        // The Entries may still be there, so nothing disappears.
        failUnderWay('failed');
        for (const item of items.values()) change(item, { cutOff: true });
      }
      commit();
    },
    stop() {
      stopped = true;
      trashes.abort();
      emptyStore();
      commit();
    },
  };

  /** At the first pick only: until then there is nothing to watch over. */
  function listen() {
    if (listening) return;
    listening = true;
    knownAccount = account();
    watchData(database.tracker, watcher);
    database.session.subscribe(() => {
      const now = account();
      const left = knownAccount !== null && now !== knownAccount;
      knownAccount = now;
      if (!left) return;
      failUnderWay('signed-out');
      commit();
    });
    database.sync.subscribe(() => {
      if (!erased()) return;
      failUnderWay('failed');
      commit();
    });
  }

  function newItem({ name, mediaType, blob }: PickedFile): UploadItem {
    // At least 1 ms above the one before, so that the order of the picks stays.
    lastCreated = Math.max(deviceNow(), lastCreated + 1);
    lines += 1;
    return {
      upload: {
        id: newId(),
        driveFileId: null,
        name,
        mediaType,
        size: blob.size,
        sent: 0,
        createdAt: utcMillis(lastCreated),
        state: { kind: 'waiting' },
        owner: { kind: 'editor' },
      },
      blob,
      account: null,
      line: lines,
      attempt: null,
      running: Promise.resolve(),
      claims: 0,
      leases: 0,
      lapse: undefined,
    };
  }

  const { arm, hold, claim } = createOwnership({ items, change, commit, discard });

  return {
    getUploads() {
      snapshot ??= [...items.values()].map(({ upload }) => upload);
      return snapshot;
    },
    subscribe: changed.subscribe,
    add(files) {
      listen();
      if (stopped) return [];
      const added = files.map(newItem);
      for (const item of added) {
        items.set(item.upload.id, item);
        arm(item);
        touch();
      }
      commit();
      return added.map(({ upload }) => upload);
    },
    retry(id) {
      const item = items.get(id);
      if (item?.upload.owner.kind !== 'editor' || item.upload.state.kind !== 'failed') return;
      lines += 1;
      item.line = lines;
      change(item, { sent: 0, state: { kind: 'waiting' } });
      commit();
    },
    discard,
    hold,
    claim,
    isClaimed: (id) => (items.get(id)?.claims ?? 0) > 0,
    finish(id, file) {
      const item = items.get(id);
      if (item?.upload.owner.kind !== 'entry' || item.claims > 0 || replacing > 0) return;
      drop(item, file === 'trash');
    },
    isReplacing: () => replacing > 0,
  };
}

const stores = new WeakMap<Database, AttachmentUploads>();

/** The one store of this `Database`. Making it touches nothing of `database`. */
export function uploadsOf(database: Database): AttachmentUploads {
  let store = stores.get(database);
  if (!store) {
    store = createUploads(database);
    stores.set(database, store);
  }
  return store;
}
