/** A Kind switch that the Save Tracker kept, and what was saved before it (#738). */
import { act } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { type BookId, type CivilDate, planLevelMove } from '@/domain';

import type { Statement } from '../client/db-client';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { BANK, FEES, filing, openKindSwitch, SALES, toIncome } from './kind-switch-setup';

afterEach(() => {
  vi.useRealTimers();
});

const HOME = 'house' as BookId;
const OTHER_PERIOD = {
  periodStart: '2026-01-01' as CivilDate,
  periodEnd: '2026-03-31' as CivilDate,
};
const EDIT_FILING: Statement = {
  sql: "UPDATE tax_filings SET period_start = '2026-07-01', period_end = '2026-09-30', updated_at = updated_at + 1",
};
const nameOf = async (app: Awaited<ReturnType<typeof openKindSwitch>>) =>
  app.storage.query('SELECT name FROM categories WHERE id = ?', [FEES.id]);

it('is written once storage is back, with its Subcategories, and says nothing', async () => {
  const app = await openKindSwitch();
  await app.keep(toIncome());
  await app.storageBack();
  expect(await app.kindOf(FEES.id)).toBe('income');
  expect(await app.kindOf(BANK.id)).toBe('income');
  expect(app.onLate).not.toHaveBeenCalled();
});

it('is refused by a filing saved meanwhile: no part is written, also not a new name', async () => {
  const app = await openKindSwitch();
  await app.keep(toIncome({ name: 'Consulting' }));
  await app.works([filing()]);
  await app.storageBack();
  expect(await app.kindOf(FEES.id)).toBe('expense');
  expect(await app.kindOf(BANK.id)).toBe('expense');
  expect(await nameOf(app)).toEqual([{ name: 'Fees' }]);
  expect(app.onLate).toHaveBeenCalledOnce();
  expect(app.onLate.mock.lastCall?.[0]).toMatchObject({
    kind: 'refused',
    refused: { storedName: 'Fees', touch: { entries: 1, filings: [{ id: 'q3' }] } },
  });
});

it.each([
  ['another period', [filing(OTHER_PERIOD)]],
  ['another Book', [...bookSeed([testBook({ id: HOME, name: 'Shop' })]), filing({ bookId: HOME })]],
])('a filing for %s only makes it plan again', async (_name, meanwhile) => {
  const app = await openKindSwitch();
  await app.keep(toIncome());
  await app.works(meanwhile);
  const before = app.sent.length;
  await app.storageBack();
  expect(app.sent.length - before).toBe(2);
  expect(await app.kindOf(FEES.id)).toBe('income');
  expect(app.onLate).not.toHaveBeenCalled();
});

it('a filing deleted meanwhile does not hold it back; one edited to cover its Entries does', async () => {
  const gone = await openKindSwitch(filing(OTHER_PERIOD));
  await gone.keep(toIncome());
  await gone.works([{ sql: 'DELETE FROM tax_filings' }]);
  await gone.storageBack();
  expect(await gone.kindOf(FEES.id)).toBe('income');

  const edited = await openKindSwitch(filing(OTHER_PERIOD));
  await edited.keep(toIncome());
  await edited.works([EDIT_FILING]);
  await edited.storageBack();
  expect(await edited.kindOf(FEES.id)).toBe('expense');
  expect(edited.onLate).toHaveBeenCalledOnce();
});

it('counts as written when only the answer was lost, also with a filing after it', async () => {
  const app = await openKindSwitch();
  app.disk.write = async (...write) => {
    await app.works(...write);
    throw new Error('answer lost');
  };
  await act(() => expect(app.save(toIncome())).rejects.toThrow('Not saved yet'));
  app.disk.write = app.works;
  await app.works([filing()]);
  await app.storageBack();
  expect(await app.kindOf(FEES.id)).toBe('income');
  expect(app.onLate).not.toHaveBeenCalled();
});

it('goes on after three failed checks, says nothing meanwhile, and tells the refusal then', async () => {
  const app = await openKindSwitch();
  await app.keep(toIncome());
  await app.works([filing()]);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const query = app.database.client.query.bind(app.database.client);
  let failed = 0;
  app.database.client.query = () => {
    failed += 1;
    return Promise.reject(new Error('unreadable'));
  };
  await act(async () => {
    await app.database.tracker.flush();
    await vi.advanceTimersByTimeAsync(5000);
  });
  expect(failed).toBeGreaterThanOrEqual(3);
  expect(app.onLate).not.toHaveBeenCalled();
  app.database.client.query = query;
  await act(() => vi.advanceTimersByTimeAsync(31_000));
  expect(app.onLate).toHaveBeenCalledOnce();
  expect(app.onLate.mock.lastCall?.[0].kind).toBe('refused');
  expect(await app.kindOf(FEES.id)).toBe('expense');
});

it('a Category deleted meanwhile stays gone, and nothing is said', async () => {
  const app = await openKindSwitch();
  await app.keep(toIncome());
  await app.works([
    { sql: 'DELETE FROM entries' },
    { sql: 'DELETE FROM categories WHERE id = ?', params: [BANK.id] },
    { sql: 'DELETE FROM categories WHERE id = ?', params: [FEES.id] },
  ]);
  await app.storageBack();
  expect(await app.kindOf(FEES.id)).toBeUndefined();
  expect(app.onLate).not.toHaveBeenCalled();
});

it.each([
  ['switched back', FEES, true, []],
  ['renamed', { ...FEES, name: 'Costs' }, false, ['failed']],
])('replaced by a newer save (%s) gives no refusal', async (_name, newer, switchesKind, told) => {
  const app = await openKindSwitch();
  await app.keep(toIncome());
  await app.keep(newer, { switchesKind });
  await app.works([filing()]);
  await app.storageBack();
  expect(await app.kindOf(FEES.id)).toBe('expense');
  expect(await nameOf(app)).toEqual([{ name: newer.name }]);
  expect(app.onLate.mock.calls.map(([late]) => late.kind)).toEqual(told);
});

it('with a level move is planned again after a rename, and tells which filing forbids it', async () => {
  const app = await openKindSwitch();
  const plan = planLevelMove({ categoryId: BANK.id, parentId: SALES.id }, [FEES, BANK, SALES]);
  if (!plan.ok) throw new Error(plan.error);
  await app.keep(plan.value.category, { move: plan.value });
  await app.keep({ ...BANK, name: 'Bank fees' });
  await app.works([filing()]);
  await app.storageBack();
  expect(await app.storage.query("SELECT * FROM categories WHERE id = 'bank'")).toMatchObject([
    { kind: 'expense', parent_id: 'fees', name: 'Bank fees' },
  ]);
  expect(app.onLate.mock.calls).toMatchObject([
    [
      {
        kind: 'refused',
        category: { id: BANK.id },
        refused: { touch: { filings: [{ id: 'q3' }] } },
      },
    ],
  ]);
});

it('is planned five times at most, then told as not saved', async () => {
  const app = await openKindSwitch(filing(OTHER_PERIOD));
  await app.keep(toIncome());
  let tries = 0;
  app.disk.write = async (...write) => {
    tries += 1;
    await app.works([{ sql: 'UPDATE tax_filings SET updated_at = updated_at + 1' }]);
    return app.works(...write);
  };
  await app.storageBack();
  expect(tries).toBe(5);
  expect(app.onLate.mock.calls.map(([late]) => late.kind)).toEqual(['failed']);
  expect(await app.kindOf(FEES.id)).toBe('expense');
});

it('"Use here" in another tab: the handover waits for the check, which refuses', async () => {
  const app = await openKindSwitch();
  await app.keep(toIncome());
  await app.works([filing()]);
  await act(() => app.database.tracker.finish());
  expect(await app.kindOf(FEES.id)).toBe('expense');
  expect(app.onLate.mock.lastCall?.[0].kind).toBe('refused');
});
