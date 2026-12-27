// @vitest-environment node
import {
  buildDeleteBundle,
  type EntryId,
  type TaxRate,
  type TaxRateId,
  type TaxRateRecord,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteGoalStatements } from '../repositories/goal-delete-repository';
import { getUndoItem, restoreStatements } from '../repositories/recently-deleted-restore';
import {
  deleteBundleStatements,
  getBinItem,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import {
  deleteTaxRateStatements,
  getTaxRateUsage,
  undoDeleteTaxRateStatements,
} from '../repositories/tax-rate-delete-repository';
import { createTaxRateStatements, listTaxRates } from '../repositories/tax-rates-repository';
import { TAX_RATE_COLUMNS } from '../repositories/table-columns';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const rate = (id: string, name: string, over: Partial<TaxRateRecord> = {}): TaxRateRecord => ({
  id: id as TaxRateId,
  name,
  label: 'HST',
  rate: 14_000 as TaxRate,
  isDefault: false,
  isArchived: false,
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(1),
  ...over,
});
const hst = rate('hst', 'Nova Scotia HST', { isDefault: true });
const taxed = (id: string, over = {}) =>
  testEntry({ id: id as EntryId, taxRateId: hst.id, accountId: null, ...over });

const seedStatement = (r: TaxRateRecord): Statement => ({
  sql: `INSERT INTO tax_rates (${TAX_RATE_COLUMNS.join(', ')}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [
    r.id,
    r.name,
    r.label,
    r.rate,
    r.isDefault ? 1 : 0,
    r.isArchived ? 1 : 0,
    r.sortOrder,
    r.createdAt,
    r.updatedAt,
  ],
});

async function open(rates: readonly TaxRateRecord[] = [hst]) {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction(rates.map(seedStatement));
}
const binIds = async () => (await listAllBinItems(client)).map((item) => item.id);
const stored = async () =>
  (await listTaxRates(client)).map((r) => `${r.id}:${String(r.isDefault)}:${String(r.isArchived)}`);

describe('Tax Rate delete', () => {
  it('moves an unused rate to Recently Deleted with a marker, titled by its Name; Undo puts it back', async () => {
    await open();
    await client.transaction(deleteTaxRateStatements(hst, utcMillis(9000), 'g1'));

    expect(await stored()).toEqual([]);
    const item = await getBinItem(client, 'g1:hst');
    expect(item).toMatchObject({ itemType: 'tax-rate', title: 'Nova Scotia HST' });
    expect(
      await client.query(
        "SELECT row_id, deleted_at FROM delete_markers WHERE table_name = 'tax_rates'",
      ),
    ).toEqual([{ row_id: 'hst', deleted_at: 9000 }]);

    if (item === null) throw new Error('missing bin item');
    await client.transaction(undoDeleteTaxRateStatements(item, utcMillis(5000)));
    expect(await stored()).toEqual(['hst:true:false']);
    expect(await binIds()).toEqual([]);
  });

  it('writes nothing when the rate is already gone', async () => {
    await open();
    await client.transaction(deleteTaxRateStatements(hst, utcMillis(9000), 'g1'));
    await client.transaction(deleteTaxRateStatements(hst, utcMillis(9500), 'g2'));
    expect(await binIds()).toEqual(['g1:hst']);
  });

  it('counts a live Entry, and the write holds back while one names the rate', async () => {
    await open();
    await client.transaction([createEntryStatement(taxed('e1'))]);
    expect(await getTaxRateUsage(client, hst.id)).toEqual({ entries: 1, deletedItems: 0 });

    await client.transaction(deleteTaxRateStatements(hst, utcMillis(9000), 'g1'));
    expect(await stored()).toEqual(['hst:true:false']);
    expect(await binIds()).toEqual([]);
  });

  it('is refused by a binned Entry only', async () => {
    await open();
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: taxed('e1'), categoryName: null }],
      utcMillis(8000),
      'gb',
    );
    await client.transaction(deleteBundleStatements(bundle));
    expect(await getTaxRateUsage(client, hst.id)).toEqual({ entries: 0, deletedItems: 1 });

    await client.transaction(deleteTaxRateStatements(hst, utcMillis(9000), 'g1'));
    expect(await stored()).toEqual(['hst:true:false']);
    expect(await binIds()).toEqual(['gb:e1']);
  });

  it("is refused by a binned Goal's scheduled Entry", async () => {
    await open();
    const goal = testGoal();
    const scheduled = taxed('sch', { goalId: goal.id, status: 'scheduled' });
    await client.transaction([goalStatement(goal), createEntryStatement(scheduled)]);
    await client.transaction(deleteGoalStatements(goal, [scheduled], utcMillis(8000), 'gg'));
    expect(await getTaxRateUsage(client, hst.id)).toEqual({ entries: 0, deletedItems: 1 });

    await client.transaction(deleteTaxRateStatements(hst, utcMillis(9000), 'g1'));
    expect(await stored()).toEqual(['hst:true:false']);
  });

  it('counts a binned rate item itself as no use of another rate', async () => {
    await open([hst, rate('gst', 'GST')]);
    await client.transaction(deleteTaxRateStatements(rate('gst', 'GST'), utcMillis(8000), 'ga'));
    expect(await getTaxRateUsage(client, hst.id)).toEqual({ entries: 0, deletedItems: 0 });
  });
});

describe('Tax Rate restore', () => {
  const restoreOf = async (id: string, now = 5000) => {
    const item = await getBinItem(client, id);
    if (item === null) throw new Error('missing bin item');
    await client.transaction(restoreStatements(item, utcMillis(now)));
  };

  it('keeps Name, Label, rate and archive state', async () => {
    const archived = rate('old', 'Old QST', {
      label: 'QST',
      rate: 9_975 as TaxRate,
      isArchived: true,
    });
    await open([archived]);
    await client.transaction(deleteTaxRateStatements(archived, utcMillis(9000), 'g1'));
    await restoreOf('g1:old');

    expect(await listTaxRates(client)).toMatchObject([
      { id: 'old', name: 'Old QST', label: 'QST', rate: 9_975, isArchived: true, isDefault: false },
    ]);
  });

  it('comes back as the default when it was the default and no live rate is', async () => {
    await open();
    await client.transaction(deleteTaxRateStatements(hst, utcMillis(9000), 'g1'));
    await restoreOf('g1:hst');
    expect(await stored()).toEqual(['hst:true:false']);
  });

  it('brings an archived rate that was the default back archived and not the default', async () => {
    const old = rate('old', 'Old QST', { isDefault: true, isArchived: true });
    await open([old]);
    await client.transaction(deleteTaxRateStatements(old, utcMillis(9000), 'g1'));
    await restoreOf('g1:old');
    expect(await stored()).toEqual(['old:false:true']);
  });

  it('does not take the default from a live default rate', async () => {
    await open();
    await client.transaction(deleteTaxRateStatements(hst, utcMillis(9000), 'g1'));
    await client.transaction(
      createTaxRateStatements(rate('gst', 'GST', { isDefault: true }), utcMillis(9100)),
    );
    await restoreOf('g1:hst');
    expect((await stored()).sort()).toEqual(['gst:true:false', 'hst:false:false']);
  });

  it('Undo throws, writing nothing, while another rate has its Name (D4)', async () => {
    await open();
    await client.transaction(deleteTaxRateStatements(hst, utcMillis(9000), 'g1'));
    await client.transaction(
      createTaxRateStatements(rate('new', 'nova scotia hst'), utcMillis(9100)),
    );
    await expect(getUndoItem(client, 'g1:hst')).rejects.toThrow();
    expect(await binIds()).toEqual(['g1:hst']);
  });

  it('takes the default back when the other default is archived', async () => {
    await open();
    await client.transaction(deleteTaxRateStatements(hst, utcMillis(9000), 'g1'));
    await client.transaction([
      seedStatement(rate('gst', 'GST', { isDefault: true, isArchived: true })),
    ]);
    await restoreOf('g1:hst');
    expect((await stored()).sort()).toEqual(['gst:true:true', 'hst:true:false']);
  });
});
