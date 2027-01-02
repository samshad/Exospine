// @vitest-environment node
import { DEFAULT_ACCOUNT_ID, utcMillis, type CurrencyCode } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listAccounts } from '../repositories/accounts-repository';
import { listCategories } from '../repositories/categories-repository';
import { confirmMainCurrencyStatements } from '../repositories/first-run-repository';
import { getMainCurrency, setMainCurrencyStatement } from '../repositories/settings-repository';
import { migrate } from '../schema/migrate';
import { createMemoryClient } from '../testing/memory-client';

const BDT = 'BDT' as CurrencyCode;
const CAD = 'CAD' as CurrencyCode;
let client: DbClient;

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
};

afterEach(async () => {
  await client.close();
});

describe('Main Currency and the Default Account', () => {
  it('has no Main Currency and no Account on a fresh database', async () => {
    await open();
    expect(await getMainCurrency(client)).toBeNull();
    expect(await listAccounts(client)).toEqual([]);
  });

  it('confirming writes the Main Currency and the Cash Account together', async () => {
    await open();
    await client.transaction(confirmMainCurrencyStatements(BDT, utcMillis(1000)));

    expect(await getMainCurrency(client)).toBe('BDT');
    expect(await listAccounts(client)).toEqual([
      {
        id: DEFAULT_ACCOUNT_ID,
        name: 'Cash',
        type: 'cash',
        last4: null,
        currency: 'BDT',
        defaultBookId: null,
        colour: null,
        sortOrder: 0,
        isDefault: true,
        isClosed: false,
      },
    ]);
  });

  it('writes nothing when the transaction fails', async () => {
    await open();
    await client.query('DROP TABLE accounts');
    await expect(
      client.transaction(confirmMainCurrencyStatements(BDT, utcMillis(1000))),
    ).rejects.toThrow();
    expect(await getMainCurrency(client)).toBeNull();
    expect(await listCategories(client)).toEqual([]);
  });

  it('skips an account row whose currency is not a valid code', async () => {
    await open();
    await client.transaction([
      {
        sql: `INSERT INTO accounts (id, name, currency, created_at, updated_at)
          VALUES ('bad', 'Bad', 'x', 0, 0)`,
      },
    ]);
    expect(await listAccounts(client)).toEqual([]);
  });

  it('confirming twice keeps one Account, and the Main Currency can change', async () => {
    await open();
    await client.transaction(confirmMainCurrencyStatements(BDT, utcMillis(1000)));
    await client.transaction(confirmMainCurrencyStatements(CAD, utcMillis(2000)));

    expect(await getMainCurrency(client)).toBe('CAD');
    const accounts = await listAccounts(client);
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.currency).toBe('BDT');
  });

  it('can change the Main Currency but offers no way to clear it', async () => {
    await open();
    await client.transaction([setMainCurrencyStatement(BDT, utcMillis(1))]);
    await client.transaction([setMainCurrencyStatement(CAD, utcMillis(2))]);
    expect(await getMainCurrency(client)).toBe('CAD');
    const settings = await import('../repositories/settings-repository');
    expect(Object.keys(settings).sort()).toEqual([
      'getAutoAddTitles',
      'getAutoPaySettings',
      'getCycleStartDay',
      'getFormattingSettings',
      'getMainCurrency',
      'getRecentlyDeletedRetention',
      'getTaxEnabled',
      'setAutoAddTitlesStatement',
      'setAutoPaySettingStatement',
      'setCycleStartDayStatement',
      'setFormattingSettingsStatements',
      'setMainCurrencyStatement',
      'setRecentlyDeletedRetentionStatement',
      'setTaxEnabledStatement',
    ]);
  });

  it('R24: a new person has 30 Categories and 242 Subcategories, in saved order', async () => {
    await open();
    await client.transaction(confirmMainCurrencyStatements(BDT, utcMillis(1000)));
    const categories = await listCategories(client);
    const main = categories.filter((c) => c.parentId === null);
    expect(categories).toHaveLength(272);
    expect(main.filter((c) => c.kind === 'expense')).toHaveLength(22);
    expect(main.filter((c) => c.kind === 'income')).toHaveLength(8);
    expect(categories.filter((c) => c.parentId !== null)).toHaveLength(242);
    const names = main.map((c) => c.name);
    expect(names).toContain('Bills and Utilities');
    expect(names).not.toContain('Utilities');
    const orders = categories.map((c) => c.sortOrder);
    expect(orders).toEqual([...orders].sort((a, b) => a - b));
    expect(main[0]).toMatchObject({ kind: 'expense', parentId: null, isArchived: false });
  });

  it('confirming twice never doubles the Categories', async () => {
    await open();
    await client.transaction(confirmMainCurrencyStatements(BDT, utcMillis(1000)));
    await client.transaction(confirmMainCurrencyStatements(CAD, utcMillis(2000)));
    expect(await listCategories(client)).toHaveLength(272);
  });

  it('skips a category row with an unknown kind', async () => {
    await open();
    await client.transaction([
      {
        sql: `INSERT INTO categories (id, name, kind, created_at, updated_at)
          VALUES ('odd', 'Odd', 'transfer', 0, 0)`,
      },
    ]);
    expect(await listCategories(client)).toEqual([]);
  });
});
