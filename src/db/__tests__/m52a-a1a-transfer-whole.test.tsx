import { seedSaved } from '@/test/seed-saved';
import { type AccountId, DEFAULT_ACCOUNT_ID, RESOLUTION_FIELDS } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useResolve } from '../hooks/use-resolution-writes';
import { createAccountStatements } from '../repositories/accounts-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { insertMarkerStatement } from '../repositories/marker-statements';
import { binAccount } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { NOW, openDisk, outcome, planPay } from './money-disk-setup';
import { day } from './schedule-fixtures';

const SAV = 'sav' as AccountId;
const [out, into] = testTransfer('tg', DEFAULT_ACCOUNT_ID, SAV, {
  status: 'scheduled',
  scheduleKind: 'repeating',
  occurredOn: day('2026-12-05'),
  dueOn: day('2026-12-05'),
  repeatEvery: 1,
  repeatUnit: 'monthly',
  seriesId: 'tg',
  seriesDay: 5,
});

const NONE = [
  'tg-in scheduled 1200 inflow 2026-12-05 2026-12-05 tg',
  'tg-out scheduled 1200 outflow 2026-12-05 2026-12-05 tg',
];
const ALL = [
  'tg-in posted 1200 inflow 2026-12-05 2026-12-10 tg',
  'tg-in_n1 scheduled 1200 inflow 2027-01-05 2027-01-05 tg_n1',
  'tg-out posted 1200 outflow 2026-12-05 2026-12-10 tg',
  'tg-out_n1 scheduled 1200 outflow 2027-01-05 2027-01-05 tg_n1',
];

async function setUp() {
  const setup = await openDisk();
  await seedSaved(
    setup.database.tracker.write('account:seed-sav', [
      ...createAccountStatements(binAccount(SAV), null, NOW),
      createEntryStatement(out),
      createEntryStatement(into),
    ]),
  );
  const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(setup.database) });
  /** One press of Pay on the Transfer, whatever storage makes of it. */
  const press = () =>
    act(async () => {
      await result.current
        .mutateAsync({ plans: [planPay([out, into])], fields: RESOLUTION_FIELDS })
        .catch(() => undefined);
    });
  return { ...setup, setup, press };
}

describe('§2 row 11: a Transfer is paid whole or not at all', () => {
  it('the write is refused for good: both halves still wait, no next half', async () => {
    const { setup, database, disk, direct, press } = await setUp();
    disk.refuse = 9;
    await press();
    await direct(
      { sql: "DELETE FROM accounts WHERE id = 'sav'", params: [] },
      insertMarkerStatement({ id: 'm-sav', tableName: 'accounts', rowId: SAV, deletedAt: NOW }),
    );
    disk.refuse = 0;
    await act(() => database.tracker.flush());
    expect(database.tracker.getState().unsavedCount).toBe(0);
    expect(await outcome(setup)).toEqual({ rows: NONE, markers: [] });
  });

  it('the write is cut after any of its statements: nothing changed, later all four', async () => {
    const whole = await setUp();
    const before = whole.disk.sent;
    await whole.press();
    expect(await outcome(whole.setup)).toEqual({ rows: ALL, markers: [] });
    const statements = whole.disk.sent - before;
    expect(statements).toBeGreaterThanOrEqual(4);

    for (let cut = 1; cut < statements; cut += 1) {
      const { setup, database, disk, press } = await setUp();
      disk.budget = cut;
      await press();
      expect(await outcome(setup), `cut after ${String(cut)}`).toEqual({
        rows: NONE,
        markers: [],
      });
      disk.budget = null;
      await act(() => database.tracker.flush());
      expect(await outcome(setup), `saved after cut ${String(cut)}`).toEqual({
        rows: ALL,
        markers: [],
      });
    }
  });
});
