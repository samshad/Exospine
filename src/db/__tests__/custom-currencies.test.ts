// @vitest-environment node
import { type CurrencyCode, type MinorUnits, parseCurrencyCode, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  countCustomCurrencyUsage,
  listCustomCurrencies,
  upsertCustomCurrencyStatement,
} from '../repositories/custom-currency-repository';
import { deleteCustomCurrencyStatements } from '../repositories/custom-currency-delete';
import { payloadToJson } from '../repositories/recently-deleted-payload';
import { setMainCurrencyStatement } from '../repositories/settings-repository';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;

afterEach(async () => {
  await client.close();
});

describe('migration 0270-custom-currencies', () => {
  it('creates custom_currencies table with expected columns and unique code constraint', async () => {
    client = await createMemoryClient();
    const result = await migrate(client);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toContain('0270-custom-currencies');

    const columns = await client.query<{ name: string }>('PRAGMA table_info(custom_currencies)');
    expect(columns.map((c) => c.name)).toEqual([
      'id',
      'code',
      'name',
      'symbol',
      'exponent',
      'created_at',
      'updated_at',
    ]);
  });

  it('lists, upserts, and deletes custom currencies', async () => {
    client = await createMemoryClient();
    await migrate(client);
    const code = parseCurrencyCode('XYZ');
    if (!code.ok) throw new Error('bad code');

    await client.transaction([
      upsertCustomCurrencyStatement(
        { id: 'cc-1', code: code.value, name: 'Test Coin', symbol: 'X', exponent: 3 },
        utcMillis(100),
      ),
    ]);

    const list1 = await listCustomCurrencies(client);
    expect(list1).toHaveLength(1);
    expect(list1[0]).toMatchObject({
      id: 'cc-1',
      code: 'XYZ',
      name: 'Test Coin',
      symbol: 'X',
      exponent: 3,
    });

    await client.transaction([
      upsertCustomCurrencyStatement(
        { id: 'cc-1', code: code.value, name: 'Renamed Coin', symbol: 'XZ', exponent: 3 },
        utcMillis(200),
      ),
    ]);
    const list2 = await listCustomCurrencies(client);
    expect(list2[0]?.name).toBe('Renamed Coin');
    expect(list2[0]?.symbol).toBe('XZ');

    await client.transaction(deleteCustomCurrencyStatements('cc-1', utcMillis(5000)));
    expect(await listCustomCurrencies(client)).toEqual([]);
  });

  it('counts usage across mainCurrency, accounts, live entries (currency & equivalent), and recently_deleted snapshots', async () => {
    client = await createMemoryClient();
    await migrate(client);
    const code = parseCurrencyCode('XYZ');
    if (!code.ok) throw new Error('bad code');

    expect(await countCustomCurrencyUsage(client, code.value)).toBe(0);

    // 1. mainCurrency in synced_settings
    await client.transaction([setMainCurrencyStatement(code.value, utcMillis(10))]);
    expect(await countCustomCurrencyUsage(client, code.value)).toBe(1);

    // 2. accounts.currency
    await client.transaction([
      {
        sql: `INSERT INTO accounts (id, name, currency, created_at, updated_at)
              VALUES ('acc-1', 'Vault', 'XYZ', 10, 10)`,
        params: [],
      },
    ]);
    expect(await countCustomCurrencyUsage(client, code.value)).toBe(2);

    // 3a. live entries.currency
    await client.transaction([
      {
        sql: `INSERT INTO entries (id, account_id, direction, amount, currency, occurred_on, created_at, updated_at)
              VALUES ('ent-1', 'acc-1', 'outflow', 500, 'XYZ', '2026-01-01', 10, 10)`,
        params: [],
      },
    ]);
    expect(await countCustomCurrencyUsage(client, code.value)).toBe(3);

    // 3b. live entries.equivalent_currency
    await client.transaction([
      {
        sql: `INSERT INTO entries (id, account_id, direction, amount, currency, occurred_on, equivalent_amount, equivalent_currency, created_at, updated_at)
              VALUES ('ent-2', 'acc-2', 'outflow', 500, 'USD', '2026-01-01', 100, 'XYZ', 10, 10)`,
        params: [],
      },
    ]);
    expect(await countCustomCurrencyUsage(client, code.value)).toBe(4);

    // 4. recently_deleted snapshot (deleted entry with equivalent_currency = XYZ)
    const deletedJson = payloadToJson({
      type: 'entry',
      entry: testEntry({
        equivalentAmount: 200 as MinorUnits,
        equivalentCurrency: code.value,
      }),
    });
    await client.transaction([
      {
        sql: `INSERT INTO recently_deleted (id, group_id, item_type, item_id, rows_json, title, currency, deleted_at, created_at, updated_at)
              VALUES ('rd-1', 'grp-1', 'entry', 'ent-3', ?, 'Deleted', 'USD', 20, 20, 20)`,
        params: [deletedJson],
      },
    ]);
    expect(await countCustomCurrencyUsage(client, code.value)).toBe(5);
  });

  const seedCurrency = async (): Promise<void> => {
    client = await createMemoryClient();
    await migrate(client);
    await client.transaction([
      upsertCustomCurrencyStatement(
        { id: 'cc-1', code: 'XYZ' as CurrencyCode, name: 'Coin', symbol: 'X', exponent: 2 },
        utcMillis(100),
      ),
    ]);
  };
  const useIt = (): Promise<void> =>
    client.transaction([
      {
        sql: `INSERT INTO accounts (id, name, currency, created_at, updated_at)
              VALUES ('acc-1', 'Vault', 'XYZ', 10, 10)`,
        params: [],
      },
    ]);

  it('keeps code and decimal places when a used currency is saved with new ones', async () => {
    await seedCurrency();
    await useIt();
    await client.transaction([
      upsertCustomCurrencyStatement(
        { id: 'cc-1', code: 'ABC' as CurrencyCode, name: 'New', symbol: 'N', exponent: 3 },
        utcMillis(200),
      ),
    ]);
    expect((await listCustomCurrencies(client))[0]).toMatchObject({ code: 'XYZ', exponent: 2 });
  });

  it('still saves a new name and symbol for a used currency', async () => {
    await seedCurrency();
    await useIt();
    await client.transaction([
      upsertCustomCurrencyStatement(
        { id: 'cc-1', code: 'ABC' as CurrencyCode, name: 'New', symbol: 'N', exponent: 3 },
        utcMillis(200),
      ),
    ]);
    expect((await listCustomCurrencies(client))[0]).toMatchObject({
      name: 'New',
      symbol: 'N',
      updatedAt: 200,
    });
  });

  it('keeps the code of a currency used only in Recently Deleted or as the Main Currency', async () => {
    const renameOnly = (at: number) =>
      client.transaction([
        upsertCustomCurrencyStatement(
          { id: 'cc-1', code: 'ABC' as CurrencyCode, name: 'Coin', symbol: 'X', exponent: 2 },
          utcMillis(at),
        ),
      ]);
    await seedCurrency();
    const deletedJson = payloadToJson({
      type: 'entry',
      entry: testEntry({
        equivalentAmount: 200 as MinorUnits,
        equivalentCurrency: 'XYZ' as CurrencyCode,
      }),
    });
    await client.transaction([
      {
        sql: `INSERT INTO recently_deleted (id, group_id, item_type, item_id, rows_json, title, currency, deleted_at, created_at, updated_at)
              VALUES ('rd-1', 'grp-1', 'entry', 'ent-3', ?, 'Deleted', 'USD', 20, 20, 20)`,
        params: [deletedJson],
      },
    ]);
    await renameOnly(200);
    expect((await listCustomCurrencies(client))[0]?.code).toBe('XYZ');

    await client.transaction([{ sql: 'DELETE FROM recently_deleted', params: [] }]);
    await client.transaction([setMainCurrencyStatement('XYZ' as CurrencyCode, utcMillis(300))]);
    await renameOnly(400);
    expect((await listCustomCurrencies(client))[0]?.code).toBe('XYZ');
  });

  it('changes code and decimal places of an unused currency', async () => {
    await seedCurrency();
    await client.transaction([
      upsertCustomCurrencyStatement(
        { id: 'cc-1', code: 'ABC' as CurrencyCode, name: 'New', symbol: 'N', exponent: 3 },
        utcMillis(200),
      ),
    ]);
    expect((await listCustomCurrencies(client))[0]).toMatchObject({ code: 'ABC', exponent: 3 });
  });
});
