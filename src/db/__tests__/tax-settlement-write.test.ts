// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';

import { type Entry, type MinorUnits, type TaxFilingId } from '@/domain';

import type { DbClient } from '../client/db-client';
import { getEntry } from '../repositories/entries-repository';
import { listTaxPaid, planSaveTaxSettlement } from '../repositories/tax-settlement-repository';
import { openStudio, STUDIO, taxOffice } from './tax-gap-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const FILING = 'filing-q1' as TaxFilingId;
const payment = (over: Partial<Entry> = {}): Entry => ({
  ...taxOffice('2026-04-15', 'outflow', 12000),
  taxFilingId: FILING,
  ...over,
});
const save = async (entry: Entry, isNew = true) =>
  client.transaction([await planSaveTaxSettlement(client, entry, isNew)]);
const paid = async () => (await listTaxPaid(client)).get(FILING) ?? [];
const count = async () =>
  (await client.query<{ n: number }>('SELECT COUNT(*) AS n FROM entries'))[0]?.n;

describe('the write of a tax payment (#706)', () => {
  it('stores one row with its filing, also when sent twice', async () => {
    client = await openStudio([]);
    const statement = await planSaveTaxSettlement(client, payment(), true);
    await client.transaction([statement]);
    await client.transaction([statement]);
    await save(payment({ amount: 999 as MinorUnits }));
    expect(await count()).toBe(1);
    expect(await getEntry(client, payment().id)).toEqual(payment());
  });

  it.each<[string, Partial<Entry>, string]>([
    ['a Category', { categoryId: 'cat-costs' as Entry['categoryId'] }, 'category-not-allowed'],
    ['no Account', { accountId: null }, 'account-required'],
    ['an amount of 0', { amount: 0 as MinorUnits }, 'amount-not-positive'],
    ['a waiting status', { status: 'scheduled' }, 'status-not-posted'],
  ])('refuses %s, new or edited, and writes nothing', async (_, over, problem) => {
    client = await openStudio([]);
    await expect(save(payment(over))).rejects.toMatchObject({ problems: [problem] });
    expect(await count()).toBe(0);
    await save(payment());
    await expect(save(payment(over), false)).rejects.toMatchObject({ problems: [problem] });
    expect(await getEntry(client, payment().id)).toEqual(payment());
  });

  it('edits the amount and keeps the side, the Book and the filing', async () => {
    client = await openStudio([]);
    await save(payment());
    const edited = payment({
      amount: 100 as MinorUnits,
      title: 'Q1',
      updatedAt: payment().updatedAt,
    });
    await save(
      { ...edited, taxFilingId: null, direction: 'inflow', bookId: 'home' as Entry['bookId'] },
      false,
    );
    const stored = await getEntry(client, edited.id);
    expect(stored).toMatchObject({ amount: 100, title: 'Q1', direction: 'outflow' });
    expect(stored).toMatchObject({ taxFilingId: FILING, bookId: STUDIO });
  });

  it('refuses the edit of a row that is gone, and of a row of another kind', async () => {
    client = await openStudio([]);
    await expect(save(payment(), false)).rejects.toMatchObject({ problems: ['entry-gone'] });
    await save(payment());
    await client.transaction([
      { sql: `UPDATE entries SET kind = 'balance-correction'`, params: [] },
    ]);
    await expect(save(payment(), false)).rejects.toMatchObject({ problems: ['kind-differs'] });
  });

  it('does not bring back a payment that was deleted before the save was sent again', async () => {
    client = await openStudio([]);
    const statement = await planSaveTaxSettlement(client, payment(), true);
    await client.transaction([
      {
        sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
          VALUES ('m1', 'entries', ?, ?, 0, 0)`,
        params: [payment().id, payment().updatedAt + 1],
      },
    ]);
    await client.transaction([statement]);
    expect(await count()).toBe(0);
  });
});

describe('paid for a filing (#706)', () => {
  it('adds several payments and takes refunds off, per currency', async () => {
    client = await openStudio([]);
    await save(payment({ id: 'a' as Entry['id'], amount: 10000 as MinorUnits }));
    await save(payment({ id: 'b' as Entry['id'], amount: 2000 as MinorUnits }));
    await save(payment({ id: 'c' as Entry['id'], amount: 500 as MinorUnits, direction: 'inflow' }));
    await save(payment({ id: 'd' as Entry['id'], taxFilingId: null }));
    expect(await paid()).toEqual([{ currency: 'CAD', paid: 11500 }]);
  });

  it('counts Posted rows only, and no other kind', async () => {
    client = await openStudio([]);
    for (const [id, column, value] of [
      ['waits', 'status', 'scheduled'],
      ['other', 'kind', 'balance-correction'],
    ] as const) {
      await save(payment({ id: id as Entry['id'] }));
      await client.transaction([
        { sql: `UPDATE entries SET ${column} = ? WHERE id = ?`, params: [value, id] },
      ]);
    }
    expect(await paid()).toEqual([]);
  });

  it('stays the same when the Book of the payments changes', async () => {
    client = await openStudio([]);
    await save(payment());
    await client.transaction([{ sql: `UPDATE entries SET book_id = 'home'`, params: [] }]);
    expect(await paid()).toEqual([{ currency: 'CAD', paid: 12000 }]);
  });
});
