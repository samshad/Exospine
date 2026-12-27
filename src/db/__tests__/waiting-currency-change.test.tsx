import type { AccountId, CivilDate, CurrencyCode } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { useUpdateAccount } from '../hooks/use-account-writes';
import { useSaveEntry } from '../hooks/use-entries';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { listAccounts } from '../repositories/accounts-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { COIN, open } from './currency-writes-setup';

const ID = 'a1' as AccountId;
const CAD = 'CAD' as CurrencyCode;
const USD = 'USD' as CurrencyCode;

it('an Entry of 12.00 CAD added while the change to USD waits never counts as USD', async () => {
  const app = await open(true);
  await app.db.transaction([accountStatement(testAccount({ id: ID, currency: CAD }))]);
  const { result } = renderHook(() => ({ account: useUpdateAccount(), entry: useSaveEntry() }), {
    wrapper: wrapperFor(app.database),
  });
  await app.keep(() => result.current.account.mutateAsync(testAccount({ id: ID, currency: USD })));
  // What the lists read meanwhile: the Entry form takes its currency from here.
  expect((await listAccounts(app.db)).find((row) => row.id === ID)?.currency).toBe('CAD');
  const entry = testEntry({ accountId: ID, currency: CAD });
  await app.keep(() =>
    result.current.entry.mutateAsync({ entry, learned: null, next: [], isNew: true }),
  );
  await app.storageBack();
  expect(app.unsaved()).toBe(0);
  const account = (await listAccounts(app.db)).find((row) => row.id === ID);
  const balance = await getAccountBalanceOn(app.db, ID, '2026-12-31' as CivilDate);
  expect({ currency: account?.currency, balance }).toEqual({ currency: 'CAD', balance: -1200 });
});

it('a waiting new name is not lost when the delete that followed it is held back', async () => {
  const app = await open();
  await app.keep(() => app.hooks().save.mutateAsync({ ...COIN, name: 'Points' }));
  await act(() => app.keep(app.remove));
  await app.useIt();
  await app.storageBack();
  expect(app.unsaved()).toBe(0);
  expect(await app.stored()).toEqual([{ code: 'XYZ', name: 'Points', exponent: 0 }]);
});
