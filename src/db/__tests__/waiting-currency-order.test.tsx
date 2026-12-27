import type { Account, AccountId, CurrencyCode } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useUpdateAccount } from '../hooks/use-account-writes';
import { useSaveEntry } from '../hooks/use-entries';
import { listAccounts } from '../repositories/accounts-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { COIN, open } from './currency-writes-setup';

const ID = 'a1' as AccountId;
const CAD = 'CAD' as CurrencyCode;
const USD = 'USD' as CurrencyCode;
const RENAMED = testAccount({ id: ID, name: 'Renamed', currency: USD });

const stage = async () => {
  const app = await open(true);
  const stored: Account = testAccount({ id: ID, name: 'Cash', currency: CAD });
  await app.db.transaction([accountStatement(stored)]);
  const { result } = renderHook(() => ({ account: useUpdateAccount(), entry: useSaveEntry() }), {
    wrapper: wrapperFor(app.database),
  });
  const entry = testEntry({ accountId: ID, currency: CAD });
  return {
    ...app,
    change: () => result.current.account.mutateAsync(RENAMED),
    add: () => result.current.entry.mutateAsync({ entry, learned: null, next: [], isNew: true }),
    account: async () => {
      const row = (await listAccounts(app.db)).find((one) => one.id === ID);
      return row && { name: row.name, currency: row.currency };
    },
  };
};

describe('a waiting change of the currency of an Account', () => {
  it('is saved whole when nothing took the Account meanwhile', async () => {
    const app = await stage();
    await app.keep(app.change);
    await app.storageBack();
    expect(await app.account()).toEqual({ name: 'Renamed', currency: 'USD' });
  });

  it('does not overtake an Entry that failed just before storage recovered', async () => {
    const app = await stage();
    await app.keep(app.change);
    await app.keep(app.add);
    app.disk.failing = false;
    vi.spyOn(app.db, 'transaction').mockRejectedValueOnce(new Error('disk busy'));
    await act(() => app.database.tracker.flush());
    await app.storageBack();
    expect(app.unsaved()).toBe(0);
    expect(await app.account()).toEqual({ name: 'Renamed', currency: 'CAD' });
  });
});

describe('waiting changes of a Custom Currency', () => {
  const rename = (app: Awaited<ReturnType<typeof open>>, name: string) =>
    app.keep(() => app.hooks().save.mutateAsync({ ...COIN, name }));
  const names = async (app: Awaited<ReturnType<typeof open>>) =>
    (await app.stored()).map((row) => row.name);

  it('an edit pressed after the delete keeps the currency', async () => {
    const app = await open();
    await app.keep(app.remove);
    await rename(app, 'Points');
    await app.storageBack();
    expect(await names(app)).toEqual(['Points']);
    expect(await app.markers()).toEqual([]);
  });

  it('an edit, a delete and an edit: the last one counts', async () => {
    const app = await open();
    await rename(app, 'Points');
    await app.keep(app.remove);
    await rename(app, 'Shells');
    await app.storageBack();
    expect(await names(app)).toEqual(['Shells']);
    expect(await app.markers()).toEqual([]);
  });

  it('a new name and a delete whose answer is lost are sent again: gone, with one marker', async () => {
    const app = await open();
    await rename(app, 'Points');
    await app.keep(app.remove);
    const real = app.db.transaction.bind(app.db);
    const sent = vi.spyOn(app.db, 'transaction').mockImplementationOnce(async (statements) => {
      await real(statements);
      throw new Error('no answer');
    });
    await app.storageBack();
    expect(app.unsaved()).toBe(1);
    await app.storageBack();
    expect(app.unsaved()).toBe(0);
    // The edit, the marker and the delete, both times.
    expect(sent.mock.calls.map(([statements]) => statements.length)).toEqual([3, 3]);
    expect(await names(app)).toEqual([]);
    expect(await app.markers()).toHaveLength(1);
  });

  it('a delete pressed twice that is held back still saves the new name', async () => {
    const app = await open();
    await rename(app, 'Points');
    await app.keep(app.remove);
    await app.keep(app.remove);
    await app.useIt();
    await app.storageBack();
    expect(await names(app)).toEqual(['Points']);
    expect(await app.markers()).toEqual([]);
  });
});
