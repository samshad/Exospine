import type { AccountId, CurrencyCode } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { useUpdateAccount } from '../hooks/use-account-writes';
import { useSaveEntry } from '../hooks/use-entries';
import { listAccounts } from '../repositories/accounts-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { open } from './currency-writes-setup';

const ID = 'a1' as AccountId;
const CAD = 'CAD' as CurrencyCode;

const stage = async () => {
  const app = await open(true);
  const late = vi.fn();
  await app.db.transaction([accountStatement(testAccount({ id: ID, currency: CAD }))]);
  const { result } = renderHook(
    () => ({ account: useUpdateAccount(late), entry: useSaveEntry() }),
    { wrapper: wrapperFor(app.database) },
  );
  const entry = testEntry({ accountId: ID, currency: CAD });
  return {
    ...app,
    late,
    change: () =>
      result.current.account.mutateAsync(testAccount({ id: ID, currency: 'USD' as CurrencyCode })),
    add: () => result.current.entry.mutateAsync({ entry, learned: null, next: [], isNew: true }),
    currency: async () => (await listAccounts(app.db)).find((row) => row.id === ID)?.currency,
  };
};

it('a kept change that gave way is told once', async () => {
  const app = await stage();
  await app.keep(app.change);
  await app.keep(app.add);
  await app.storageBack();
  expect(app.late.mock.calls.map(([result]) => result as unknown)).toEqual(['currency-kept']);
});

it('a change pressed twice while it waits is told once, for the newer one', async () => {
  const app = await stage();
  await app.keep(app.change);
  await app.keep(app.change);
  await app.keep(app.add);
  await app.storageBack();
  expect(app.late).toHaveBeenCalledOnce();
  expect([await app.currency(), app.unsaved()]).toEqual(['CAD', 0]);
});

it('a change whose answer is lost is sent again and told as saved', async () => {
  const app = await stage();
  const real = app.db.transaction.bind(app.db);
  vi.spyOn(app.db, 'transaction').mockImplementationOnce(async (statements) => {
    await real(statements);
    throw new Error('no answer');
  });
  await act(async () => {
    await expect(app.change()).rejects.toThrow('Not saved yet');
  });
  await app.storageBack();
  expect(app.late.mock.calls.map(([result]) => result as unknown)).toEqual(['saved']);
  expect([await app.currency(), app.unsaved()]).toEqual(['USD', 0]);
});

it('a waiting change of an Account that is gone by then ends without a word', async () => {
  const app = await stage();
  await app.keep(app.change);
  await app.db.transaction([{ sql: 'DELETE FROM accounts WHERE id = ?', params: [ID] }]);
  await app.storageBack();
  expect(app.late.mock.calls.map(([result]) => result as unknown)).toEqual(['saved']);
  expect([await app.currency(), app.unsaved()]).toEqual([undefined, 0]);
});

it('a waiting change is counted as lost after "Use here" in another tab', async () => {
  const app = await stage();
  await app.keep(app.change);
  await app.keep(app.add);
  await act(() => app.database.tracker.finish());
  app.database.tracker.stop();
  app.disk.failing = false;
  expect(await app.lostAtNextStart()).toBe(2);
  expect([await app.currency(), app.late.mock.calls]).toEqual(['CAD', []]);
});

it('a change pressed after an Entry that waits is told under the press', async () => {
  const app = await stage();
  await app.keep(app.add);
  app.disk.failing = false;
  await act(async () => {
    expect(await app.change()).toBe('currency-kept');
  });
});
