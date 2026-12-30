import { seedSaved } from '@/test/seed-saved';
import { type AccountId, buildDeleteBundle, type Entry, RESOLUTION_FIELDS } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { useResolve } from '../hooks/use-resolution-writes';
import { createAccountStatements } from '../repositories/accounts-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { insertMarkerStatement } from '../repositories/marker-statements';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { resolutionStatements, stampPlan } from '../repositories/schedule-statements';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { binAccount } from '../testing/bin-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { NOW, openDisk, outcome, planPay, TODAY } from './money-disk-setup';
import { amountOf, bill, eid } from './schedule-fixtures';

const SAV = 'sav' as AccountId;
const row = bill('b1', '2026-12-05');
/** What a press writes when the person typed another amount. */
const WITH_AMOUNT = [...RESOLUTION_FIELDS, 'amount'] as const;
const WAITING = 'b1 scheduled 1200 outflow 2026-12-05 2026-12-05 ';
const NEXT = 'b1_n1 scheduled 1200 outflow 2027-01-05 2027-01-05 ';

type Disk = Awaited<ReturnType<typeof openDisk>>;

/** Auto-pay's write is refused and kept, `elsewhere` happens, then storage recovers. */
async function keptAutoPay(elsewhere: (setup: Disk) => Promise<void>) {
  const setup = await openDisk();
  const { database, disk } = setup;
  await seedSaved(
    database.tracker.write('entry:seed-ap', [
      setAutoPaySettingStatement('repeating', true, NOW),
      createEntryStatement(row),
    ]),
  );
  const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
  disk.refuse = 9;
  await act(async () => {
    await result.current.mutateAsync({ today: TODAY }).catch(() => undefined);
  });
  expect(database.tracker.getState().unsavedCount).toBe(1);
  await elsewhere(setup);
  disk.refuse = 0;
  await act(() => database.tracker.flush());
  expect(database.tracker.getState().unsavedCount).toBe(0);
  return outcome(setup);
}

describe('§2 row 4: Entry changed before the retry, Auto-pay writes nothing', () => {
  it('control, nothing changed: the kept write pays once and makes one next bill', async () => {
    expect(await keptAutoPay(() => Promise.resolve())).toEqual({
      rows: ['b1 posted 1200 outflow 2026-12-05 2026-12-05 ', NEXT],
      markers: [],
    });
  });

  it('edited elsewhere: the edited bill still waits and there is no next bill', async () => {
    const after = await keptAutoPay(({ direct }) =>
      direct({ sql: "UPDATE entries SET amount = 9999 WHERE id = 'b1'", params: [] }),
    );
    expect(after).toEqual({
      rows: ['b1 scheduled 9999 outflow 2026-12-05 2026-12-05 '],
      markers: [],
    });
  });

  it('paid elsewhere at 70.00: that payment and its one next bill stay as they are', async () => {
    const paid = stampPlan(planPay([row], amountOf(7000)), NOW);
    const after = await keptAutoPay(({ direct }) =>
      direct(...resolutionStatements(paid, WITH_AMOUNT)),
    );
    expect(after).toEqual({
      rows: ['b1 posted 7000 outflow 2026-12-05 2026-12-10 ', NEXT],
      markers: [],
    });
  });

  it('deleted elsewhere: the bill does not come back, only its Delete Marker stays', async () => {
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: row, categoryName: null }],
      NOW,
      'g-b1',
    );
    const after = await keptAutoPay(({ direct }) => direct(...deleteBundleStatements(bundle)));
    expect(after).toEqual({ rows: [], markers: [['b1', 50_000]] });
  });
});

describe('§2 row 5: Account deleted before the retry', () => {
  it('write is refused by ledger-check', async () => {
    const setup = await openDisk();
    const { database, disk, direct } = setup;
    const own: Entry = { ...row, accountId: SAV };
    await seedSaved(
      database.tracker.write('account:seed-sav', [
        ...createAccountStatements(binAccount(SAV), null, NOW),
        createEntryStatement(own),
      ]),
    );
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
    disk.refuse = 9;
    await act(async () => {
      await result.current
        .mutateAsync({ plans: [planPay([own])], fields: RESOLUTION_FIELDS })
        .catch(() => undefined);
    });
    await direct(
      { sql: "DELETE FROM accounts WHERE id = 'sav'", params: [] },
      insertMarkerStatement({ id: 'm-sav', tableName: 'accounts', rowId: SAV, deletedAt: NOW }),
    );
    disk.refuse = 0;
    await act(() => database.tracker.flush());
    expect((await outcome(setup)).rows).toEqual([WAITING]);
  });
});

describe('§2 row 9: pressed again after closing and opening the box', () => {
  it('Pay while the save is under way, close, open, Pay again: one payment, one next', async () => {
    const setup = await openDisk();
    const { database, disk } = setup;
    await seedSaved(database.tracker.write('entry:seed-b1', [createEntryStatement(row)]));
    const open = () => renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
    const press = (box: ReturnType<typeof open>, plan: ReturnType<typeof planPay>) =>
      box.result.current.mutateAsync({ plans: [plan], fields: WITH_AMOUNT });
    const held: (() => void)[] = [];
    disk.held = held;
    const first = open();
    let one: Promise<unknown> = Promise.resolve();
    await act(async () => {
      one = press(first, planPay([row]));
      await waitFor(() => {
        expect(held).toHaveLength(1);
      });
    });
    first.unmount();

    // The box opened again still reads a waiting bill: the first save has not landed.
    const seen = await getEntry(database.client, eid('b1'));
    if (seen?.status !== 'scheduled') throw new Error('the first save landed too early');
    const second = open();
    await act(async () => {
      const two = press(second, planPay([seen], amountOf(9000)));
      expect(await getEntry(database.client, eid('b1'))).toMatchObject({ status: 'scheduled' });
      disk.held = null;
      held[0]?.();
      await Promise.all([one, two]);
    });
    expect(await outcome(setup)).toEqual({
      rows: ['b1 posted 1200 outflow 2026-12-05 2026-12-10 ', NEXT],
      markers: [],
    });
  });
});
