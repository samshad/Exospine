/** An Entry whose Book was only its Account's default follows it to another Account (02 §4.2.4, #700). */
import {
  type AccountId,
  type BookId,
  buildDeleteBundle,
  type EntryId,
  HOME_BOOK_ID,
  utcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

const SHOP = 'shop' as BookId;
const SIDE = 'side' as BookId;
const NEW = 'new' as AccountId;
const NOW = utcMillis(9_000_000);

/** An Entry in `bookId` on the old Account (default Book Shop), beside a new Account (default Side). */
async function setup(bookId: BookId, isClosed: boolean) {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  const old = testAccount({ id: 'old' as AccountId, defaultBookId: SHOP, isClosed });
  const other = testAccount({ id: NEW, name: 'New', defaultBookId: SIDE });
  const entry = testEntry({ id: 'e1' as EntryId, accountId: old.id, bookId });
  await writeBin(database, [
    ...bookSeed([testBook({ id: SHOP, name: 'Shop' }), testBook({ id: SIDE, name: 'Side' })]),
    accountStatement(old),
    accountStatement(other),
    createEntryStatement(entry),
  ]);
  const saved = () => storage.query('SELECT account_id, book_id FROM entries');
  return { storage, database, old, other, entry, saved };
}

const CASES: [string, BookId, BookId][] = [
  ['the old default stays (ADR 0021, 0046)', SHOP, SHOP],
  ['set by hand stays', HOME_BOOK_ID, HOME_BOOK_ID],
];

describe('the Book of an Entry that moves', () => {
  it.each(CASES)('Restore to another Account: %s', async (_name, before, after) => {
    const { storage, database, other, entry, saved } = await setup(before, true);
    const target = { type: 'entry', entry, categoryName: null } as const;
    const bundle = buildDeleteBundle([target], utcMillis(5000), 'g');
    await writeBin(database, deleteBundleStatements(bundle));
    const plan = await planRestoreItem(storage, 'g:e1', NOW, other.id);
    await writeBin(database, plan.statements);
    expect(await saved()).toEqual([{ account_id: NEW, book_id: after }]);
  });

  it.each(CASES)('Account Merge: %s', async (_name, before, after) => {
    const { storage, database, old, other, saved } = await setup(before, false);
    await writeBin(database, await mergeAccountStatements(storage, old, other, NOW));
    expect(await saved()).toEqual([{ account_id: NEW, book_id: after }]);
  });
});
