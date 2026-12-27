// @vitest-environment node
import { type BookId, type CivilDate, type TaxFilingId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { deleteBookStatements, getBookUsage } from '../repositories/book-delete-repository';
import { listBooks } from '../repositories/books-repository';
import { getBinItem, listAllBinItems } from '../repositories/recently-deleted-repository';
import { deleteForeverStatements } from '../repositories/recently-deleted-restore';
import { planUnmarkTaxFiling } from '../repositories/tax-filing-unmark-repository';
import { listTaxFilings } from '../repositories/tax-filings-repository';
import { migrate } from '../schema/migrate';
import { bookSeed, testBook } from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const studio = testBook({ id: 'studio' as BookId, name: 'Design Studio' });
const shop = testBook({ id: 'shop' as BookId, name: 'Shop', sortOrder: 2 });

const q2 = { periodStart: '2026-04-01' as CivilDate, periodEnd: '2026-06-30' as CivilDate };
const ofStudio = testTaxFiling('q3', { bookId: studio.id });

const open = async (...filings: ReturnType<typeof testTaxFiling>[]) => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([...bookSeed([studio, shop]), ...filings.map(taxFilingStatement)]);
};

const bookIds = async () => (await listBooks(client)).map((book) => book.id);

describe('the use of a Book by Tax Filings', () => {
  it('counts the filings that name the Book, not another Book or all business Books (story 88)', async () => {
    await open(
      ofStudio,
      testTaxFiling('q2', { ...q2, bookId: studio.id }),
      testTaxFiling('shop', { bookId: shop.id }),
      testTaxFiling('all'),
    );
    expect(await getBookUsage(client, studio.id)).toMatchObject({ taxFilings: 2 });
    expect(await getBookUsage(client, shop.id)).toMatchObject({ taxFilings: 1 });
  });

  it('counts the filings of an archived Book (story 86)', async () => {
    await open(ofStudio);
    await client.transaction([
      { sql: 'UPDATE books SET is_archived = 1 WHERE id = ?', params: [studio.id] },
    ]);
    expect(await getBookUsage(client, studio.id)).toMatchObject({ taxFilings: 1 });
  });

  it('lets a Book go when the only filing is for all business Books', async () => {
    await open(testTaxFiling('all'));
    await client.transaction(deleteBookStatements(studio, utcMillis(9000), 'g1'));
    expect(await bookIds()).not.toContain(studio.id);
  });

  it('keeps the Book in the write itself when a filing names it (story 88)', async () => {
    await open(ofStudio);
    await client.transaction(deleteBookStatements(studio, utcMillis(9000), 'g1'));
    expect(await bookIds()).toContain(studio.id);
    expect(await listAllBinItems(client)).toEqual([]);
    expect(await client.query('SELECT row_id FROM delete_markers')).toEqual([]);
  });

  it('counts an unmarked filing as a deleted item until it is deleted forever (story 88)', async () => {
    await open(ofStudio);
    const unmark = await planUnmarkTaxFiling(client, 'q3' as TaxFilingId, utcMillis(100), 'u1');
    await client.transaction(unmark ?? []);
    expect(await listTaxFilings(client)).toEqual([]);

    expect(await getBookUsage(client, studio.id)).toEqual({
      entries: 0,
      budgets: 0,
      loans: 0,
      taxFilings: 0,
      deletedItems: 1,
    });
    await client.transaction(deleteBookStatements(studio, utcMillis(9000), 'g1'));
    expect(await bookIds()).toContain(studio.id);

    const item = await getBinItem(client, 'u1:q3');
    if (item === null) throw new Error('missing bin item');
    await client.transaction(deleteForeverStatements(item, utcMillis(9500)));
    await client.transaction(deleteBookStatements(studio, utcMillis(9900), 'g2'));
    expect(await bookIds()).not.toContain(studio.id);
  });
});
