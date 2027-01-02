/**
 * Undo of several bills at once, and of a Transfer, after a next one got a receipt (M5.5 build plan
 * §6 "Undo", story 35).
 */
import {
  type AccountId,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  type MinorUnits,
  planResolution,
  RESOLUTION_FIELDS,
  undoRefusedText,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useResolve, useUndoResolution } from '../hooks/use-resolution-writes';
import {
  linkAttachmentStatement,
  stampEntryStatement,
} from '../repositories/attachments-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { namesOn, openWith } from './attachments-entry-change-setup';
import { attachmentRows, entryRows, testAttachment } from './helpers/attachments';
import { amountOf, bill, day, eid, stamp } from './schedule-fixtures';

const NEEDS_ATTENTION = "Couldn't undo. The next one has attachments or needs attention.";

/** Resolves each group on 10 Dec in one write, then puts one receipt on `receiptOn`. */
async function resolved(
  action: 'pay' | 'skip',
  groups: readonly (readonly Entry[])[],
  receiptOn: string,
  seed: readonly Parameters<typeof openWith>[0][number][] = [],
) {
  const { database, client } = await openWith([
    ...seed,
    ...groups.flat().map(createEntryStatement),
  ]);
  const wrapper = wrapperFor(database);
  const resolve = renderHook(() => useResolve(), { wrapper }).result;
  const undo = renderHook(() => useUndoResolution(), { wrapper }).result;
  const plans = groups.map((rows) =>
    planResolution(rows, {
      action,
      paidOn: day('2026-12-10'),
      amount: null,
      fromNowOn: false,
      fallbackId: () => crypto.randomUUID(),
      stamp: 'now',
      now: stamp(50_000),
    }),
  );
  const done = await act(() => resolve.current.mutateAsync({ plans, fields: RESOLUTION_FIELDS }));
  const added = testAttachment({
    id: 'at-new',
    entryId: receiptOn as EntryId,
    fileName: 'new.jpg',
  });
  await database.tracker.write('entry:receipt', [
    linkAttachmentStatement(added),
    stampEntryStatement(receiptOn as EntryId, utcMillis(Date.now())),
  ]);
  expect(await namesOn(client, receiptOn)).toEqual(['new.jpg']);

  return { client, undo: () => act(() => undo.current.mutateAsync(done.undo)) };
}

type App = Awaited<ReturnType<typeof resolved>>;

/** Status, amount, date and Account as stored; null when the Entry is not stored. */
async function money(app: App, id: string) {
  const entry = await getEntry(app.client, eid(id));
  return entry === null ? null : [entry.status, entry.amount, entry.occurredOn, entry.accountId];
}

const refusals = (result: Awaited<ReturnType<App['undo']>>) =>
  result.refused.map(({ reason, count }) => [undoRefusedText(reason), count]);

describe.each([
  ['Mark paid', 'pay', 'posted', '2026-12-10'],
  ['Skip', 'skip', 'skipped', '2026-12-05'],
] as const)('Undo after %s', (_, action, status, resolvedOn) => {
  it('refuses only the bill whose next one has the receipt, and undoes the other', async () => {
    const second = bill('e2', '2026-12-06', { amount: amountOf(3400) });
    const app = await resolved(action, [[bill('e1', '2026-12-05')], [second]], 'e1_n1');
    expect(await money(app, 'e2_n1')).toEqual([
      'scheduled',
      3400,
      '2027-01-06',
      DEFAULT_ACCOUNT_ID,
    ]);
    const files = await attachmentRows(app.client);

    const result = await app.undo();

    expect(result.undone).toBe(1);
    expect(refusals(result)).toEqual([[NEEDS_ATTENTION, 1]]);
    expect(await money(app, 'e1')).toEqual([status, 1200, resolvedOn, DEFAULT_ACCOUNT_ID]);
    expect(await money(app, 'e1_n1')).toEqual([
      'scheduled',
      1200,
      '2027-01-05',
      DEFAULT_ACCOUNT_ID,
    ]);
    expect(await money(app, 'e2')).toEqual(['scheduled', 3400, '2026-12-06', DEFAULT_ACCOUNT_ID]);
    expect(await money(app, 'e2_n1')).toBeNull();
    expect(await money(app, 'other')).toEqual(['posted', 777, '2026-11-03', DEFAULT_ACCOUNT_ID]);
    expect(await attachmentRows(app.client)).toEqual(files);
  });

  it('is refused for a Transfer when the receipt is on the second next half', async () => {
    const from = 'chq' as AccountId;
    const to = 'sav' as AccountId;
    const halves = testTransfer('mv', from, to, {
      amount: 5000 as MinorUnits,
      status: 'scheduled',
      scheduleKind: 'repeating',
      occurredOn: day('2026-12-05'),
      dueOn: day('2026-12-05'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesId: 'mv',
      seriesDay: 5,
    });
    const accounts = [
      accountStatement(testAccount({ id: from, name: 'Chequing' })),
      accountStatement(testAccount({ id: to, name: 'Savings' })),
    ];
    const app = await resolved(action, [halves], 'mv-in_n1', accounts);
    expect(await money(app, 'mv-out_n1')).toEqual(['scheduled', 5000, '2027-01-05', from]);
    const entries = await entryRows(app.client);
    const files = await attachmentRows(app.client);

    const result = await app.undo();

    expect(result.undone).toBe(0);
    expect(refusals(result)).toEqual([[NEEDS_ATTENTION, 1]]);
    expect(await money(app, 'mv-out')).toEqual([status, 5000, resolvedOn, from]);
    expect(await money(app, 'mv-in')).toEqual([status, 5000, resolvedOn, to]);
    expect(await entryRows(app.client)).toEqual(entries);
    expect(await attachmentRows(app.client)).toEqual(files);
  });
});
