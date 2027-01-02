/** A way back that changes the Entry, and a delete that is never taken back. */
import { type AccountId, DEFAULT_ACCOUNT_ID, type EntryId } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { listAttachments } from '../repositories/attachments-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { binEntry, writeBin } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';
import { binItems, expectEntry } from './attachments-way-back-check';
import { type App, ONE_ENTRY, OTHER_ENTRY, WAYS } from './attachments-way-back-setup';
import { attachmentRows, storedAttachment } from './helpers/attachments';
import { LOAN } from './loan-action-setup';
import { openLoanApp, paid } from './undo-loan-setup';

const SPARE = 'spare' as AccountId;

describe('Restore to another Account, because the old one is closed', () => {
  it('keeps the Attachments of the Entry, now on the chosen Account', async () => {
    const app = await ONE_ENTRY.open();
    await writeBin(app.database, [accountStatement(testAccount({ id: SPARE, name: 'Spare' }))]);
    const rows = await attachmentRows(app.client);
    await ONE_ENTRY.remove(app);
    await writeBin(app.database, [
      { sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?', params: [DEFAULT_ACCOUNT_ID] },
    ]);
    const [itemId = ''] = await binItems(app);

    const outcome = await act(() =>
      app.hooks.current.restoreItem.mutateAsync({ itemId, targetAccountId: SPARE }),
    );

    expect(outcome).toEqual({ kind: 'restored' });
    for (const entry of ONE_ENTRY.entries) {
      await expectEntry(app, { ...entry, accountId: SPARE });
    }
    expect(await attachmentRows(app.client)).toEqual(rows);
    await expectEntry(app, OTHER_ENTRY);
  });
});

describe('a Loan payment restored without its Loan', () => {
  it('shows its two Attachments again', async () => {
    const { categoryId } = testEntry({});
    const payment = paid('row', 20000, { categoryId });
    const app = await openLoanApp([payment], { countedCategoryId: categoryId });
    const other = binEntry('e2');
    await app.storage.transaction([
      createEntryStatement(other),
      storedAttachment({ id: 'at-a', entryId: payment.id, createdAt: other.updatedAt }),
      storedAttachment({ id: 'at-b', entryId: payment.id }),
      storedAttachment({ id: 'at-other', entryId: other.id }),
    ]);
    const read = (entryId: EntryId) =>
      listAttachments(app.storage, { entryId, transferGroup: null });
    const before = await read(payment.id);
    expect(before.map((row) => row.id)).toEqual(['at-b', 'at-a']);
    const rows = await attachmentRows(app.storage);
    const otherBefore = await getEntry(app.storage, other.id);

    await app.remove(payment);
    expect(await getEntry(app.storage, payment.id)).toBeNull();
    expect(await attachmentRows(app.storage)).toEqual(rows);
    await app.storage.transaction([
      { sql: "UPDATE loans SET currency = 'EUR' WHERE id = ?", params: [LOAN] },
    ]);
    const itemId = await app.binItem(payment.id);
    const outcome = await act(() => app.hooks.current.withoutLoan.mutateAsync(itemId));

    expect(outcome).toEqual({ kind: 'restored' });
    expect(await getEntry(app.storage, payment.id)).toMatchObject({
      id: 'row',
      amount: 20000,
      accountId: DEFAULT_ACCOUNT_ID,
      occurredOn: '2026-12-01',
      loanId: null,
    });
    expect(await read(payment.id)).toEqual(before);
    expect(await attachmentRows(app.storage)).toEqual(rows);
    expect(await getEntry(app.storage, other.id)).toEqual(otherBefore);
    expect((await read(other.id)).map((row) => row.id)).toEqual(['at-other']);
  });
});

const FOR_GOOD: readonly [string, (app: App) => Promise<unknown>][] = [
  [
    'Delete forever',
    async (app) => {
      for (const itemId of await binItems(app)) {
        await act(() => app.hooks.current.deleteForever.mutateAsync(itemId));
      }
    },
  ],
  ['Empty now', (app) => act(() => app.hooks.current.emptyBin.mutateAsync())],
];

describe.each(FOR_GOOD)('deleted for good by %s', (_, drop) => {
  it.each(WAYS)('keeps the rows of $way stored, and no other Entry shows them', async (way) => {
    const app = await way.open();
    const rows = await attachmentRows(app.client);
    await way.remove(app);
    expect(await binItems(app)).not.toEqual([]);

    await drop(app);

    expect(await binItems(app)).toEqual([]);
    for (const { id } of way.entries) {
      expect(await getEntry(app.client, id as EntryId)).toBeNull();
    }
    expect(await attachmentRows(app.client)).toEqual(rows);
    await expectEntry(app, OTHER_ENTRY);
    const later = binEntry('later');
    await writeBin(app.database, [createEntryStatement(later)]);
    await expectEntry(app, {
      id: later.id,
      amount: later.amount,
      accountId: DEFAULT_ACCOUNT_ID,
      occurredOn: later.occurredOn,
      transferGroup: null,
      shows: [],
    });
  });
});
