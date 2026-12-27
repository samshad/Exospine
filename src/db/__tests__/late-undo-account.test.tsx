import {
  type AccountId,
  buildDeleteBundle,
  type DeleteTarget,
  EMPTY_CLOSE_PLAN,
  type EntryId,
  utcMillis,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { useMergeAccounts } from '../hooks/use-account-merge';
import { useCloseAccount } from '../hooks/use-account-writes';
import { useUndoGroup } from '../hooks/use-undo-group';
import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';

const SOURCE = testAccount();
const OTHER = testAccount({ id: 'acc-other' as AccountId, name: 'Other' });
const entry = testEntry({ id: 'e1' as EntryId, accountId: SOURCE.id });
const ENTRY: DeleteTarget = { type: 'entry', entry, categoryName: null };
const HALVES = testTransfer('t', SOURCE.id, OTHER.id);
const TRANSFER: DeleteTarget = {
  type: 'transfer',
  halves: HALVES,
  fromName: 'From',
  toName: 'To',
};

/** `targets` are in Recently Deleted, in the delete action `g`; `SOURCE` and `OTHER` are live. */
async function openWithBin(...targets: DeleteTarget[]) {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  const entries = targets.flatMap((target) =>
    target.type === 'entry' ? [target.entry] : target.type === 'transfer' ? target.halves : [],
  );
  await writeBin(database, [accountStatement(SOURCE), accountStatement(OTHER)]);
  await writeBin(database, entries.map(createEntryStatement));
  await writeBin(
    database,
    deleteBundleStatements(buildDeleteBundle(targets, utcMillis(Date.now()), 'g')),
  );
  const onLate = vi.fn();
  const { result } = renderHook(
    () => ({ close: useCloseAccount(), merge: useMergeAccounts(), undo: useUndoGroup(onLate) }),
    { wrapper: wrapperFor(database) },
  );
  const works = storage.transaction.bind(storage);
  return {
    storage,
    works,
    flush: () => database.tracker.flush(),
    finish: () => database.tracker.finish(),
    onLate,
    merge: () => result.current.merge.mutateAsync({ source: SOURCE, target: OTHER }),
    close: () =>
      result.current.close.mutateAsync({
        account: SOURCE,
        primaryId: null,
        plan: EMPTY_CLOSE_PLAN,
        viewedBookId: null,
      }),
    undo: () => result.current.undo.mutateAsync('g'),
    /** Storage refuses these presses, so each is kept; then they are written in order. */
    keptThenSaved: async (...presses: (() => Promise<unknown>)[]) => {
      storage.transaction = () => Promise.reject(new Error('disk full'));
      for (const press of presses) {
        await expect(act(press)).rejects.toThrow('Not saved yet');
      }
      storage.transaction = works;
      await act(() => database.tracker.flush());
    },
    live: () => storage.query('SELECT id, account_id FROM entries ORDER BY id'),
    bin: () => storage.query('SELECT item_id FROM recently_deleted'),
    accounts: () => storage.query("SELECT id, is_closed FROM accounts WHERE id LIKE 'acc-%'"),
  };
}

it('a kept Undo lands once on the Account that a kept merge moved its Entry to', async () => {
  const app = await openWithBin(ENTRY);
  await app.keptThenSaved(app.merge, app.undo);
  await waitFor(async () => {
    expect(await app.live()).toEqual([{ id: 'e1', account_id: OTHER.id }]);
  });
  expect(await app.accounts()).toEqual([{ id: OTHER.id, is_closed: 0 }]);
  expect(await app.bin()).toEqual([]);
  expect(app.onLate).not.toHaveBeenCalled();
});

it('a kept Undo of a Transfer that a kept merge dropped is refused once, and nothing is stored', async () => {
  const app = await openWithBin(TRANSFER);
  await app.keptThenSaved(app.merge, app.undo);
  await waitFor(() => {
    expect(app.onLate).toHaveBeenCalled();
  });
  expect(app.onLate.mock.calls).toEqual([[expect.objectContaining({ kind: 'failed' })]]);
  expect(await app.accounts()).toEqual([{ id: OTHER.id, is_closed: 0 }]);
  expect(await app.live()).toEqual([]);
  expect(await app.bin()).toEqual([]);
});

it('a kept Undo brings back the rest when the kept merge dropped one Transfer of it', async () => {
  const app = await openWithBin(TRANSFER, ENTRY);
  await app.keptThenSaved(app.merge, app.undo);
  await waitFor(async () => {
    expect(await app.live()).toEqual([{ id: 'e1', account_id: OTHER.id }]);
  });
  expect(await app.bin()).toEqual([]);
});

it('a kept Undo lands once after two merges, the second just before its new plan, and a lost answer', async () => {
  const third = testAccount({ id: 'acc-third' as AccountId, name: 'Third' });
  const far = testAccount({ id: 'acc-far' as AccountId, name: 'Far' });
  const halves = testTransfer('kept', SOURCE.id, far.id);
  const app = await openWithBin(TRANSFER, ENTRY, { ...TRANSFER, halves });
  await app.works([third, far].map(accountStatement));
  app.storage.transaction = () => Promise.reject(new Error('disk full'));
  await expect(act(app.merge)).rejects.toThrow('Not saved yet');
  await expect(act(app.undo)).rejects.toThrow('Not saved yet');
  // 1: the merge. 2: the Undo, held back. 3: its new plan, too late again. 4: written, not heard.
  let writes = 0;
  app.storage.transaction = async (statements) => {
    writes += 1;
    if (writes === 3) {
      const now = utcMillis(Date.now());
      await app.works(await mergeAccountStatements(app.storage, OTHER, third, now));
    }
    await app.works(statements);
    if (writes === 4) throw new Error('answer lost');
  };
  await act(app.flush);
  await waitFor(() => {
    expect(writes).toBe(4);
  });
  await act(app.flush);
  await waitFor(() => {
    expect(writes).toBe(5);
  });
  await act(app.finish);
  const live = await app.live();
  expect(live).toHaveLength(3);
  expect(live).toContainEqual({ id: 'e1', account_id: third.id });
  for (const [half, accountId] of [
    [halves[0], third.id],
    [halves[1], far.id],
  ] as const) {
    expect(live).toContainEqual({ id: half.id, account_id: accountId });
  }
  expect(await app.bin()).toEqual([]);
  expect(app.onLate).not.toHaveBeenCalled();
});

it.each(['pressed', 'kept'] as const)(
  'an Undo that is %s is refused when its Account is gone without a merge',
  async (how) => {
    const app = await openWithBin(ENTRY);
    const gone = () =>
      app.works([{ sql: 'DELETE FROM accounts WHERE id = ?', params: [SOURCE.id] }]);
    if (how === 'pressed') {
      await gone();
      await expect(act(app.undo)).rejects.toThrow('The account is gone.');
    } else {
      app.storage.transaction = () => Promise.reject(new Error('disk full'));
      await expect(act(app.undo)).rejects.toThrow('Not saved yet');
      await gone();
      app.storage.transaction = app.works;
      await act(app.flush);
      await waitFor(() => {
        expect(app.onLate).toHaveBeenCalled();
      });
      expect(app.onLate.mock.calls).toEqual([[expect.objectContaining({ kind: 'failed' })]]);
    }
    expect(await app.live()).toEqual([]);
    expect(await app.bin()).toEqual([{ item_id: 'e1' }]);
  },
);

it('an Undo onto a closed Account works, pressed or kept', async () => {
  const pressed = await openWithBin(ENTRY);
  await act(pressed.close);
  await act(pressed.undo);
  const kept = await openWithBin(ENTRY);
  await kept.keptThenSaved(kept.close, kept.undo);
  for (const app of [pressed, kept]) {
    expect(await app.accounts()).toContainEqual({ id: SOURCE.id, is_closed: 1 });
    expect(await app.live()).toEqual([{ id: 'e1', account_id: SOURCE.id }]);
    expect(await app.bin()).toEqual([]);
    expect(app.onLate).not.toHaveBeenCalled();
  }
});

it('an ordinary Undo, pressed or kept, brings an Entry and both halves back once', async () => {
  const pressed = await openWithBin(ENTRY, TRANSFER);
  await act(pressed.undo);
  const kept = await openWithBin(ENTRY, TRANSFER);
  await kept.keptThenSaved(kept.undo);
  for (const app of [pressed, kept]) {
    expect(await app.live()).toHaveLength(3);
    expect(await app.bin()).toEqual([]);
    expect(app.onLate).not.toHaveBeenCalled();
  }
});

it('an Undo whose answer was lost brings the Entry back once and says nothing more', async () => {
  const app = await openWithBin(ENTRY);
  let lost = false;
  app.storage.transaction = async (statements) => {
    await app.works(statements);
    if (lost) return;
    lost = true;
    throw new Error('answer lost');
  };
  await expect(act(app.undo)).rejects.toThrow('Not saved yet');
  app.storage.transaction = app.works;
  await act(async () => {
    await app.merge(); // Writes what waits first.
  });
  expect(lost).toBe(true);
  expect(await app.live()).toEqual([{ id: 'e1', account_id: OTHER.id }]);
  expect(await app.bin()).toEqual([]);
  expect(app.onLate).not.toHaveBeenCalled();
});
