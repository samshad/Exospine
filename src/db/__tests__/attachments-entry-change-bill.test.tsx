/**
 * A bill paid or skipped keeps its receipt; the next occurrence it makes is a new Entry with none
 * (stories 32 and 34).
 */
import { DEFAULT_ACCOUNT_ID, planResolution, RESOLUTION_FIELDS } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { useResolve, useUndoResolution } from '../hooks/use-resolution-writes';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { moneyOf, namesOn, openWith, receiptOn, watchRows } from './attachments-entry-change-setup';
import { bill, day, eid, stamp } from './schedule-fixtures';

const TODAY = day('2026-12-10');
const NOW = stamp(50_000);

/** The monthly bill `e1` of 12.00, due 5 Dec 2026, with one receipt. */
async function open() {
  const row = bill('e1', '2026-12-05');
  const { database, client } = await openWith([
    createEntryStatement(row),
    receiptOn('e1'),
    setAutoPaySettingStatement('repeating', true, NOW),
  ]);
  const wrapper = wrapperFor(database);
  return {
    row,
    client,
    wrapper,
    unchanged: await watchRows(client),
    status: async () => (await getEntry(client, eid('e1')))?.status,
  };
}

async function press(app: Awaited<ReturnType<typeof open>>, action: 'pay' | 'skip') {
  const resolve = renderHook(() => useResolve(), { wrapper: app.wrapper }).result;
  const plan = planResolution([app.row], {
    action,
    paidOn: TODAY,
    amount: null,
    fromNowOn: false,
    fallbackId: () => 'fb',
    stamp: 'now',
    now: NOW,
  });
  return act(() => resolve.current.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS }));
}

describe.each([
  ['Mark paid', 'pay', 'posted', '2026-12-10'],
  ['Skip', 'skip', 'skipped', '2026-12-05'],
] as const)('%s of a bill', (_, action, status, paidDate) => {
  it('keeps its receipt, and the next occurrence starts with none', async () => {
    const app = await open();

    await press(app, action);

    expect(await app.status()).toBe(status);
    expect(await moneyOf(app.client, 'e1')).toEqual([1200, paidDate, DEFAULT_ACCOUNT_ID]);
    expect(await namesOn(app.client, 'e1')).toEqual(['receipt.jpg']);
    expect(await moneyOf(app.client, 'e1_n1')).toEqual([1200, '2027-01-05', DEFAULT_ACCOUNT_ID]);
    expect(await namesOn(app.client, 'e1_n1')).toEqual([]);
    await app.unchanged();
  });

  it('then Undo keeps the receipt on the waiting bill', async () => {
    const app = await open();
    const written = await press(app, action);
    const undo = renderHook(() => useUndoResolution(), { wrapper: app.wrapper }).result;

    const undone = await act(() => undo.current.mutateAsync(written.undo));

    expect(undone).toEqual({ undone: 1, refused: [] });
    expect(await app.status()).toBe('scheduled');
    expect(await moneyOf(app.client, 'e1')).toEqual([1200, '2026-12-05', DEFAULT_ACCOUNT_ID]);
    expect(await namesOn(app.client, 'e1')).toEqual(['receipt.jpg']);
    expect(await moneyOf(app.client, 'e1_n1')).toBeNull();
    await app.unchanged();
  });
});

describe('Auto-pay of a bill', () => {
  it('keeps its receipt, and the next occurrence starts with none', async () => {
    const app = await open();
    const run = renderHook(() => useAutoPayRun(), { wrapper: app.wrapper }).result;

    const result = await act(() => run.current.mutateAsync({ today: TODAY }));

    expect(result.paid).toBe(1);
    expect(await app.status()).toBe('posted');
    const paid = await getEntry(app.client, eid('e1'));
    expect([paid?.amount, paid?.dueOn, paid?.accountId]).toEqual([
      1200,
      '2026-12-05',
      DEFAULT_ACCOUNT_ID,
    ]);
    expect(await namesOn(app.client, 'e1')).toEqual(['receipt.jpg']);
    expect(await moneyOf(app.client, 'e1_n1')).toEqual([1200, '2027-01-05', DEFAULT_ACCOUNT_ID]);
    expect(await namesOn(app.client, 'e1_n1')).toEqual([]);
    await app.unchanged();
  });
});
