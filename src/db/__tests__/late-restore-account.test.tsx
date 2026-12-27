import {
  type Account,
  type AccountId,
  buildDeleteBundle,
  type DeleteTarget,
  EMPTY_CLOSE_PLAN,
  type EntryId,
  utcMillis,
} from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { useCloseAccount } from '../hooks/use-account-writes';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';

const OTHER = testAccount({ id: 'acc-other' as AccountId, name: 'Other' });

/** `target` is in Recently Deleted; its Accounts are `account` and `OTHER`. */
async function openWithBin(
  account: Account,
  target: DeleteTarget & { type: 'entry' | 'transfer' },
) {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  const entries = target.type === 'entry' ? [target.entry] : target.halves;
  await writeBin(database, [accountStatement(account), accountStatement(OTHER)]);
  await writeBin(database, entries.map(createEntryStatement));
  const bundle = buildDeleteBundle([target], utcMillis(Date.now()), 'g');
  await writeBin(database, deleteBundleStatements(bundle));
  const onLate = vi.fn();
  const { result } = renderHook(
    () => ({ close: useCloseAccount(), restore: useRestoreItem(onLate) }),
    { wrapper: wrapperFor(database) },
  );
  const bin = () => storage.query<{ id: string }>('SELECT id FROM recently_deleted');
  const [item] = await bin();
  return {
    hooks: result,
    itemId: item?.id ?? '',
    onLate,
    /** Storage refuses these presses, so each is kept; then they are written in order. */
    keptThenSaved: async (...presses: (() => Promise<unknown>)[]) => {
      const works = storage.transaction.bind(storage);
      storage.transaction = () => Promise.reject(new Error('disk full'));
      for (const press of presses) {
        await expect(act(press)).rejects.toThrow('Not saved yet');
      }
      storage.transaction = works;
      await act(() => database.tracker.flush());
    },
    live: () => storage.query('SELECT id FROM entries'),
    bin,
    accounts: () => storage.query("SELECT id, is_closed FROM accounts WHERE id LIKE 'acc-%'"),
  };
}

it('a kept Restore does not land on a picked Account whose kept close was written first', async () => {
  const closed = testAccount({ isClosed: true });
  const entry = testEntry({ id: 'e1' as EntryId, accountId: closed.id });
  const app = await openWithBin(closed, { type: 'entry', entry, categoryName: null });
  const { close, restore } = app.hooks.current;
  await app.keptThenSaved(
    () =>
      close.mutateAsync({
        account: OTHER,
        primaryId: null,
        plan: EMPTY_CLOSE_PLAN,
        viewedBookId: null,
      }),
    () => restore.mutateAsync({ itemId: app.itemId, targetAccountId: OTHER.id }),
  );
  expect(await app.accounts()).toContainEqual({ id: OTHER.id, is_closed: 1 });
  expect(await app.live()).toEqual([]);
  expect(await app.bin()).toEqual([{ id: app.itemId }]);
});

it.each(['from', 'to'] as const)(
  'a kept Restore of a Transfer writes neither half once the kept close of its "%s" Account was written',
  async (side) => {
    const account = testAccount();
    const ends =
      side === 'from' ? ([account.id, OTHER.id] as const) : ([OTHER.id, account.id] as const);
    const halves = testTransfer('t', ...ends);
    const target = { type: 'transfer', halves, fromName: 'From', toName: 'To' } as const;
    const app = await openWithBin(account, target);
    const { close, restore } = app.hooks.current;
    await app.keptThenSaved(
      () =>
        close.mutateAsync({ account, primaryId: null, plan: EMPTY_CLOSE_PLAN, viewedBookId: null }),
      () => restore.mutateAsync({ itemId: app.itemId }),
    );
    await waitFor(() => {
      expect(app.onLate).toHaveBeenCalled();
    });
    expect(await app.accounts()).toContainEqual({ id: account.id, is_closed: 1 });
    expect(await app.live()).toEqual([]);
    expect(await app.bin()).toEqual([{ id: app.itemId }]);
    expect(app.onLate.mock.calls).toEqual([
      [
        expect.objectContaining({
          kind: 'settled',
          result: expect.objectContaining({ kind: 'refused' }) as unknown,
        }),
      ],
    ]);
  },
);
