/** #714, way 3: the real Auto-pay run must not turn a waiting Balance Correction into money. */
import { DEFAULT_ACCOUNT_ID, type Entry, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { openBinDatabase } from '../testing/bin-fixture';
import { amountOf, bill, day } from './schedule-fixtures';

const TODAY = day('2026-12-10');

/** A counted balance that waits, due today, as a Subscription. */
const waitingCorrection = (): Entry =>
  bill('c1', '2026-12-10', {
    kind: 'balance-correction',
    categoryId: null,
    title: 'Balance correction',
    amount: amountOf(5000),
    scheduleKind: 'subscription',
  });

describe('Auto-pay and a waiting Balance Correction (#714)', () => {
  it('leaves the balance as it was with the Subscription switch on', async () => {
    const database = await openBinDatabase();
    await database.tracker.write('entry:seed-rows', [
      createEntryStatement(waitingCorrection()),
      setAutoPaySettingStatement('subscriptions', true, utcMillis(1)),
    ]);
    const balance = () => getAccountBalanceOn(database.client, DEFAULT_ACCOUNT_ID, TODAY);
    const before = await balance();

    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync({ today: TODAY }));

    expect(await balance()).toBe(before);
    expect(
      await database.client.query('SELECT status, due_on FROM entries ORDER BY due_on'),
    ).toEqual([{ status: 'scheduled', due_on: '2026-12-10' }]);
  });
});
