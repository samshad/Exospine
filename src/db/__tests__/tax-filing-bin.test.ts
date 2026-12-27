// @vitest-environment node
import {
  type BookId,
  buildDeleteBundle,
  type TaxFiling,
  type TaxFilingId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { createBookStatement } from '../repositories/books-repository';
import { deleteBudgetStatements, listBudgetLinks } from '../repositories/budget-delete-repository';
import { listBudgets } from '../repositories/budgets-repository';
import { payloadFromJson } from '../repositories/recently-deleted-payload';
import {
  getUndoItem,
  planRestoreItem,
  restoreStatements,
} from '../repositories/recently-deleted-restore';
import {
  deleteBundleStatements,
  getBinItem,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { listTaxFilings } from '../repositories/tax-filings-repository';
import { migrate } from '../schema/migrate';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const studio = {
  id: 'studio' as BookId,
  name: 'Design Studio',
  kind: 'business',
  colour: null,
  icon: null,
  sortOrder: 1,
  isDefault: false,
  isArchived: false,
} as const;

/** Every field set, so a lost one shows. */
const full = testTaxFiling('q3', {
  taxLabel: 'HST',
  bookId: studio.id,
  note: 'Sent online',
  createdAt: utcMillis(5),
  updatedAt: utcMillis(6),
});
/** Every nullable field null. */
const bare = testTaxFiling('q3');

async function open(...filings: readonly TaxFiling[]) {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    createBookStatement(studio, utcMillis(1)),
    ...filings.map(taxFilingStatement),
  ]);
}

/** Moves a stored filing to Recently Deleted as item `g1:<id>`. */
async function deleteFiling(filing: TaxFiling) {
  const target = { type: 'tax-filing', filing, bookName: studio.name } as const;
  await client.transaction(
    deleteBundleStatements(buildDeleteBundle([target], utcMillis(9000), 'g1')),
  );
}

async function binItem(id = 'g1:q3') {
  const item = await getBinItem(client, id);
  if (item === null) throw new Error('missing bin item');
  return item;
}
const binIds = async () => (await listAllBinItems(client)).map((item) => item.id);

describe('Tax Filing in Recently Deleted', () => {
  it.each([
    ['with a label, a Book and a note', full],
    ['for all business Books, with no label and no note', bare],
  ])('comes back as it was, %s, stamped by the restore (story 83)', async (_name, filing) => {
    await open(filing);
    await deleteFiling(filing);
    expect(await listTaxFilings(client)).toEqual([]);
    expect(
      await client.query(
        "SELECT row_id, deleted_at FROM delete_markers WHERE table_name = 'tax_filings'",
      ),
    ).toEqual([{ row_id: 'q3', deleted_at: 9000 }]);

    await client.transaction(restoreStatements(await binItem(), utcMillis(20_000)));

    expect(await listTaxFilings(client)).toEqual([{ ...filing, updatedAt: 20_000 }]);
    expect(await binIds()).toEqual([]);
  });

  it('leaves a live row with the same id alone and drops the item', async () => {
    await open(full);
    await deleteFiling(full);
    const item = await binItem();
    await client.transaction([taxFilingStatement({ ...full, note: 'newer' })]);

    await client.transaction(restoreStatements(item, utcMillis(20_000)));

    expect((await listTaxFilings(client)).map((filing) => filing.note)).toEqual(['newer']);
    expect(await binIds()).toEqual([]);
  });

  it('writes the filing even beside the same return, so it is never lost (rule 14)', async () => {
    await open(full);
    await deleteFiling(full);
    const item = await binItem();
    await client.transaction([taxFilingStatement({ ...full, id: 'again' as TaxFilingId })]);

    await client.transaction(restoreStatements(item, utcMillis(20_000)));

    expect((await listTaxFilings(client)).map((filing) => filing.id)).toEqual(['again', 'q3']);
  });

  it('writes nothing once the item is gone from the bin', async () => {
    await open(full);
    await deleteFiling(full);
    const item = await binItem();
    await client.transaction([{ sql: 'DELETE FROM recently_deleted', params: [] }]);

    await client.transaction(restoreStatements(item, utcMillis(20_000)));

    expect(await listTaxFilings(client)).toEqual([]);
  });

  it('Undo gives the item while nothing stops it', async () => {
    await open(full);
    await deleteFiling(full);
    expect((await getUndoItem(client, 'g1:q3')).itemType).toBe('tax-filing');
  });

  it.each([
    ['the same return is on record again', taxFilingStatement({ ...full, id: 'n' as TaxFilingId })],
    ['its Book is gone', { sql: "DELETE FROM books WHERE id = 'studio'", params: [] }],
  ])('Undo throws, writing nothing, when %s (stories 84, 87)', async (_name, change) => {
    await open(full);
    await deleteFiling(full);
    await client.transaction([change]);
    const before = await listTaxFilings(client);

    await expect(getUndoItem(client, 'g1:q3')).rejects.toThrow();

    expect(await listTaxFilings(client)).toEqual(before);
    expect(await binIds()).toEqual(['g1:q3']);
  });

  it('does not stop a Budget coming back when the filings cannot be read', async () => {
    await open(full);
    await deleteFiling(full);
    const budget = testBudget();
    await client.transaction([budgetStatement(budget)]);
    await client.transaction(
      deleteBudgetStatements(
        budget,
        [],
        await listBudgetLinks(client, budget.id),
        utcMillis(9000),
        'g2',
      ),
    );
    await client.query('DROP TABLE tax_filings');

    const plan = await planRestoreItem(client, `g2:${budget.id}`, utcMillis(20_000));
    await client.transaction(plan.statements);

    expect(plan.outcome).toEqual({ kind: 'restored' });
    expect((await listBudgets(client)).map((restored) => restored.id)).toEqual([budget.id]);
    expect(await binIds()).toEqual(['g1:q3']);
  });
});

describe('Tax Filing payload', () => {
  const read = (filing: object) => payloadFromJson(JSON.stringify({ type: 'tax-filing', filing }));

  it('reads every field back', () => {
    expect(read(full)).toEqual({ type: 'tax-filing', filing: full });
    expect(read(bare)).toEqual({ type: 'tax-filing', filing: bare });
  });

  it.each([
    ['id', ' q3'],
    ['periodStart', '2026-07-32'],
    ['periodEnd', 20260930],
    ['filedOn', 'yesterday'],
    ['taxLabel', 5],
    ['bookId', ''],
    ['note', false],
    ['createdAt', '5'],
    ['updatedAt', null],
  ])('refuses a wrong or a missing %s', (field, wrong) => {
    expect(read({ ...full, [field]: wrong })).toBeNull();
    expect(read({ ...full, [field]: undefined })).toBeNull();
  });

  it('refuses an item with no filing', () => {
    expect(payloadFromJson(JSON.stringify({ type: 'tax-filing' }))).toBeNull();
  });
});
