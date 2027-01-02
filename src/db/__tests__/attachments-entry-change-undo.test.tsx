/**
 * A copy is a new Entry without Attachments (story 34). A receipt added to a new row stamps it, so
 * the Undo that would remove the row is refused (plan §2, "Undo of a Loan payment or of a bulk copy").
 */
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useBulkCopy, useUndoBulkCopy } from '../hooks/use-bulk-copy-writes';
import {
  linkAttachmentStatement,
  stampEntryStatement,
} from '../repositories/attachments-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import type { SaveTracker } from '../save/save-tracker';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import {
  bystander,
  moneyOf,
  namesOn,
  openWith,
  receiptOn,
  watchRows,
} from './attachments-entry-change-setup';
import { testAttachment } from './helpers/attachments';
import { LOAN } from './loan-action-setup';
import { openLoanApp } from './undo-loan-setup';

const FROM = 'from' as AccountId;
const TO = 'to' as AccountId;
const DAY_OF_PAYMENT = '2026-12-19' as CivilDate;

/** As the app adds a receipt: the link and the Entry's new stamp in one transaction. */
async function addReceipt(tracker: SaveTracker, entryId: string) {
  // A stamp from a later millisecond than the row's own.
  await new Promise((resolve) => setTimeout(resolve, 5));
  const added = testAttachment({
    id: 'at-new',
    entryId: entryId as EntryId,
    fileName: 'new.jpg',
  });
  await tracker.write('entry:receipt', [
    linkAttachmentStatement(added),
    stampEntryStatement(added.entryId, utcMillis(Date.now())),
  ]);
}

/** `e1` on a Closed Account, copied to an open one by the bulk copy. */
async function copied() {
  const { database, client } = await openWith([
    accountStatement(testAccount({ id: FROM, name: 'Old' })),
    accountStatement(testAccount({ id: TO, name: 'New' })),
    createEntryStatement(testEntry({ id: 'e1' as EntryId, accountId: FROM, categoryId: null })),
    receiptOn('e1'),
    { sql: "UPDATE accounts SET is_closed = 1 WHERE id = 'from'", params: [] },
  ]);
  const wrapper = wrapperFor(database);
  const copy = renderHook(() => useBulkCopy(), { wrapper }).result;
  const undo = renderHook(() => useUndoBulkCopy(), { wrapper }).result;
  const rows = await getSelectionRows(client, ['e1']);
  const unchanged = await watchRows(client);
  const done = await act(() =>
    copy.current.mutateAsync({ rows, targetId: TO, viewedBookId: null }),
  );
  const { token } = done;
  const id = token?.copies[0]?.id;
  if (token === null || id === undefined) throw new Error('no copy');
  return {
    client,
    tracker: database.tracker,
    id,
    unchanged,
    undo: () => act(() => undo.current.mutateAsync(token)),
  };
}

describe('a copy to another Account', () => {
  it('starts without Attachments, and the original keeps its own', async () => {
    const app = await copied();

    expect((await moneyOf(app.client, app.id))?.[0]).toBe(1200);
    expect((await moneyOf(app.client, app.id))?.[2]).toBe('to');
    expect(await namesOn(app.client, app.id)).toEqual([]);
    expect(await moneyOf(app.client, 'e1')).toEqual([1200, '2026-12-12', 'from']);
    expect(await namesOn(app.client, 'e1')).toEqual(['receipt.jpg']);
    await app.unchanged();
  });

  it('is removed by Undo while nothing was added to it', async () => {
    const app = await copied();

    expect(await app.undo()).toEqual({ removed: 1, left: 0 });

    expect(await moneyOf(app.client, app.id)).toBeNull();
    expect(await namesOn(app.client, 'e1')).toEqual(['receipt.jpg']);
    await app.unchanged();
  });

  it('stays with its receipt when Undo is pressed after one was added', async () => {
    const app = await copied();
    const before = await moneyOf(app.client, app.id);
    await addReceipt(app.tracker, app.id);

    expect(await app.undo()).toEqual({ removed: 0, left: 1 });

    expect([before?.[0], before?.[2]]).toEqual([1200, 'to']);
    expect(await moneyOf(app.client, app.id)).toEqual(before);
    expect(await namesOn(app.client, app.id)).toEqual(['new.jpg']);
    expect(await moneyOf(app.client, 'e1')).toEqual([1200, '2026-12-12', 'from']);
    expect(await namesOn(app.client, 'e1')).toEqual(['receipt.jpg']);
    expect(await namesOn(app.client, 'other')).toEqual(['other.pdf']);
    expect(await moneyOf(app.client, 'other')).toEqual([777, '2026-11-03', DEFAULT_ACCOUNT_ID]);
  });
});

/** A payment of 250.00 on a Loan of 1,000.00, recorded by the real hook. */
async function paid() {
  const app = await openLoanApp([], { countedCategoryId: 'cat-groceries' as CategoryId });
  await app.tracker.write('entry:bystander', bystander());
  const unchanged = await watchRows(app.storage);
  const done = await act(() =>
    app.hooks.current.pay.mutateAsync({
      loanId: LOAN,
      seen: null,
      amount: 25000,
      date: DAY_OF_PAYMENT,
      today: DAY_OF_PAYMENT,
      accountId: null,
      paying: null,
    }),
  );
  if (done.kind !== 'done') throw new Error(`not paid: ${done.reason}`);
  const id = done.created[0]?.id;
  if (id === undefined) throw new Error('no payment');
  return {
    ...app,
    id,
    unchanged,
    undoPayment: () => act(() => app.hooks.current.undoAction.mutateAsync(done.undo)),
  };
}

describe('the Undo of a Loan payment', () => {
  it('removes the payment while nothing was added to it', async () => {
    const app = await paid();

    expect((await app.undoPayment()).kind).toBe('done');

    expect(await moneyOf(app.storage, app.id)).toBeNull();
    await app.unchanged();
  });

  it('is refused after a receipt was added, and the payment and its receipt stay', async () => {
    const app = await paid();
    const before = await moneyOf(app.storage, app.id);
    await addReceipt(app.tracker, app.id);

    expect((await app.undoPayment()).kind).toBe('refused');

    expect(before?.slice(0, 2)).toEqual([25000, '2026-12-19']);
    expect(await moneyOf(app.storage, app.id)).toEqual(before);
    expect(await namesOn(app.storage, app.id)).toEqual(['new.jpg']);
    expect(await namesOn(app.storage, 'other')).toEqual(['other.pdf']);
    expect(await moneyOf(app.storage, 'other')).toEqual([777, '2026-11-03', DEFAULT_ACCOUNT_ID]);
  });
});
