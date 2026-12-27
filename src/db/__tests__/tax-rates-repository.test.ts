// @vitest-environment node
import {
  defaultTaxRate,
  type TaxRate,
  type TaxRateId,
  type TaxRateRecord,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  archiveTaxRateStatements,
  createTaxRateStatements,
  listTaxRates,
  unarchiveTaxRateStatement,
  undoArchiveTaxRateStatements,
  updateTaxRateStatements,
} from '../repositories/tax-rates-repository';
import { deleteTaxRateStatements } from '../repositories/tax-rate-delete-repository';
import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
};
const now = (n: number) => utcMillis(n);
const rate = (id: string, over: Partial<TaxRateRecord> = {}): TaxRateRecord => ({
  id: id as TaxRateId,
  name: id,
  label: 'HST',
  rate: 14_000 as TaxRate,
  isDefault: false,
  isArchived: false,
  sortOrder: 0,
  createdAt: now(1),
  updatedAt: now(1),
  ...over,
});
const add = (r: TaxRateRecord, at = 10) => client.transaction(createTaxRateStatements(r, now(at)));
const flags = async () =>
  (
    await client.query<{ id: string; is_default: number; is_archived: number }>(
      'SELECT id, is_default, is_archived FROM tax_rates ORDER BY id',
    )
  ).map((row) => `${row.id}:${String(row.is_default)}${String(row.is_archived)}`);

describe('Tax Rate repository', () => {
  it('migration 0410 makes the complete table with no foreign keys', async () => {
    await open();
    const columns = await client.query<{ name: string; notnull: number }>(
      'SELECT name, "notnull" FROM pragma_table_info(\'tax_rates\')',
    );
    expect(columns.map((c) => c.name)).toEqual([
      'id',
      'name',
      'label',
      'rate',
      'is_default',
      'is_archived',
      'sort_order',
      'created_at',
      'updated_at',
    ]);
    expect(await client.query("SELECT * FROM pragma_foreign_key_list('tax_rates')")).toEqual([]);
  });

  it('adds a rate with both stamps and lists it back', async () => {
    await open();
    await add(rate('ns', { name: 'Nova Scotia HST', rate: 14_975 as TaxRate }), 50);
    expect(await listTaxRates(client)).toEqual([
      rate('ns', {
        name: 'Nova Scotia HST',
        rate: 14_975 as TaxRate,
        createdAt: now(50),
        updatedAt: now(50),
      }),
    ]);
  });

  it('edits name, label, rate and default and stamps updated_at only', async () => {
    await open();
    await add(rate('a'), 10);
    await client.transaction(
      updateTaxRateStatements(
        rate('a', { name: 'New', label: 'GST', rate: 5_000 as TaxRate, isDefault: true }),
        now(20),
      ),
    );
    expect(await listTaxRates(client)).toEqual([
      rate('a', {
        name: 'New',
        label: 'GST',
        rate: 5_000 as TaxRate,
        isDefault: true,
        createdAt: now(10),
        updatedAt: now(20),
      }),
    ]);
  });

  it('an edit never touches an Entry', async () => {
    await open();
    await add(rate('a'));
    await client.transaction([
      {
        sql: `INSERT INTO entries (id, kind, direction, status, amount, currency, occurred_on, title, note,
          tax_rate_id, tax_label, tax_rate, tax_amount, tax_is_manual, created_at, updated_at)
          VALUES ('e1', 'standard', 'expense', 'completed', 1140, 'CAD', '2025-01-01', 't', '',
          'a', 'HST', 14000, 140, 0, 1, 1)`,
      },
    ]);
    const before = await client.query('SELECT * FROM entries');
    await client.transaction(
      updateTaxRateStatements(rate('a', { label: 'GST', rate: 5_000 as TaxRate }), now(30)),
    );
    expect(await client.query('SELECT * FROM entries')).toEqual(before);
  });

  it('a new default clears the old one in the same write', async () => {
    await open();
    await add(rate('a', { isDefault: true }));
    await add(rate('b', { isDefault: true }));
    expect(await flags()).toEqual(['a:00', 'b:10']);
    await client.transaction(updateTaxRateStatements(rate('a', { isDefault: true }), now(40)));
    expect(await flags()).toEqual(['a:10', 'b:00']);
  });

  it('saving with the default off leaves none', async () => {
    await open();
    await add(rate('a', { isDefault: true }));
    await client.transaction(updateTaxRateStatements(rate('a', { isDefault: false }), now(40)));
    expect(await flags()).toEqual(['a:00']);
  });

  it('archive clears the default; Undo gives it back only when no other live rate is default', async () => {
    await open();
    await add(rate('a', { isDefault: true }));
    await add(rate('b'));
    await client.transaction(archiveTaxRateStatements('a' as TaxRateId, now(50)));
    expect(await flags()).toEqual(['a:01', 'b:00']);
    await client.transaction(undoArchiveTaxRateStatements(rate('a', { isDefault: true }), now(60)));
    expect(await flags()).toEqual(['a:10', 'b:00']);

    await client.transaction(archiveTaxRateStatements('a' as TaxRateId, now(70)));
    await client.transaction(updateTaxRateStatements(rate('b', { isDefault: true }), now(80)));
    await client.transaction(undoArchiveTaxRateStatements(rate('a', { isDefault: true }), now(90)));
    expect(await flags()).toEqual(['a:00', 'b:10']);
  });

  it('unarchive never makes a rate the default', async () => {
    await open();
    await add(rate('a', { isDefault: true }));
    await client.transaction(archiveTaxRateStatements('a' as TaxRateId, now(50)));
    await client.transaction([unarchiveTaxRateStatement('a' as TaxRateId, now(60))]);
    expect(await flags()).toEqual(['a:00']);
  });

  describe('with a leftover second default (Backup or Sync)', () => {
    const twoDefaults = async () => {
      await open();
      await client.transaction([
        {
          sql: `INSERT INTO tax_rates (id, name, label, rate, is_default, is_archived, created_at, updated_at)
            VALUES ('a', 'a', 'HST', 14000, 1, 0, 1, 5), ('b', 'b', 'HST', 14000, 1, 0, 1, 9)`,
        },
      ]);
    };
    const effective = async () => defaultTaxRate(await listTaxRates(client))?.id ?? null;

    it('switching the default off leaves none', async () => {
      await twoDefaults();
      expect(await effective()).toBe('b');
      await client.transaction(updateTaxRateStatements(rate('b', { isDefault: false }), now(20)));
      expect(await effective()).toBeNull();
    });

    it('archiving the default leaves none', async () => {
      await twoDefaults();
      await client.transaction(archiveTaxRateStatements('b' as TaxRateId, now(20)));
      expect(await effective()).toBeNull();
    });

    it('deleting the default leaves none', async () => {
      await twoDefaults();
      await client.transaction(
        deleteTaxRateStatements(rate('b', { isDefault: true }), now(20), 'g'),
      );
      expect(await effective()).toBeNull();
    });

    it('saving or archiving a rate that does not hold the default keeps the default', async () => {
      await twoDefaults();
      await client.transaction(updateTaxRateStatements(rate('a', { isDefault: false }), now(20)));
      expect(await effective()).toBe('b');
      await client.transaction(archiveTaxRateStatements('a' as TaxRateId, now(30)));
      expect(await effective()).toBe('b');
    });
  });

  it('unarchive clears a stray default mark an archived row got from Sync or a Backup', async () => {
    await open();
    await client.transaction([
      {
        sql: `INSERT INTO tax_rates (id, name, label, rate, is_default, is_archived, created_at, updated_at)
          VALUES ('a', 'A', 'HST', 14000, 1, 1, 1, 1)`,
      },
    ]);
    await client.transaction([unarchiveTaxRateStatement('a' as TaxRateId, now(60))]);
    expect(await flags()).toEqual(['a:00']);
  });

  it('lists by sort order then name and skips a row whose rate or id does not parse', async () => {
    await open();
    await add(rate('z', { name: 'Alpha', sortOrder: 1 }));
    await add(rate('y', { name: 'Beta' }));
    await add(rate('x', { name: 'Alpha' }));
    await client.transaction([
      {
        sql: `INSERT INTO tax_rates (id, name, label, rate, created_at, updated_at)
          VALUES ('bad-rate', 'Bad', 'X', 100000, 1, 1), (' ', 'Bad id', 'X', 5000, 1, 1)`,
      },
    ]);
    expect((await listTaxRates(client)).map((r) => r.id)).toEqual(['x', 'y', 'z']);
  });
});
