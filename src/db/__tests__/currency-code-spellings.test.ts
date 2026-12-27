// @vitest-environment node
/** #691: a code stored in lower case, which only a hand-made Backup makes. */
import { type CurrencyCode, type MinorUnits, registryWithFallback, utcMillis } from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import {
  countCustomCurrencyUsage,
  listCustomCurrencies,
} from '../repositories/custom-currency-repository';
import { deleteCustomCurrencyStatements } from '../repositories/custom-currency-delete';
import { migrate } from '../schema/migrate';
import { saveCurrency } from '../testing/currency-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
beforeEach(async () => {
  client = await createMemoryClient();
  await migrate(client);
});
afterEach(async () => {
  await client.close();
});

const add = (id: string, code: string, exponent: number) =>
  client.transaction([
    {
      sql: `INSERT INTO custom_currencies (id, code, name, symbol, exponent, created_at, updated_at)
        VALUES (?, ?, ?, '', ?, 0, 0)`,
      params: [id, code, code, exponent],
    },
  ]);
const account = (currency: string) =>
  client.transaction([
    {
      sql: `INSERT INTO accounts (id, name, currency, created_at, updated_at)
        VALUES ('a1', 'Vault', ?, 0, 0)`,
      params: [currency],
    },
  ]);
const stored = () => client.query('SELECT code, exponent FROM custom_currencies ORDER BY id');

describe('two spellings of one code', () => {
  it.each([
    ['PTS first', ['PTS', 'pts']],
    ['pts first', ['pts', 'PTS']],
  ])('are listed capitals first, and that one wins (%s saved)', async (_name, codes) => {
    for (const code of codes) await add(code, code, code === 'PTS' ? 0 : 2);
    const list = await listCustomCurrencies(client);
    expect(list.map(({ id }) => id)).toEqual(['PTS', 'pts']);
    const own = registryWithFallback(list)
      .all()
      .filter((c) => c.isCustom);
    expect(own).toMatchObject([{ code: 'PTS', exponent: 0 }]);
  });
});

describe('a code stored in lower case', () => {
  it('that is used is counted, and neither edited nor deleted', async () => {
    await saveCurrency(client, 'pts', 0, 100);
    await account('PTS');
    const [listed] = await listCustomCurrencies(client);
    if (listed === undefined) throw new Error('not listed');
    expect(await countCustomCurrencyUsage(client, listed.code)).toBe(1);
    await saveCurrency(client, 'PTS', 2, 200);
    await client.transaction(deleteCustomCurrencyStatements('cc-1', listed.updatedAt));
    expect(await stored()).toEqual([{ code: 'pts', exponent: 0 }]);
  });

  const bin = (currency: string, rows: string, title = 'Deleted') =>
    client.transaction([
      {
        sql: `INSERT INTO recently_deleted (id, group_id, item_type, item_id, rows_json, title,
          currency, deleted_at, created_at, updated_at)
          VALUES ('rd-1', 'g-1', 'entry', 'e-1', ?, ?, ?, 0, 0, 0)`,
        params: [rows, title, currency],
      },
    ]);
  const mainCurrency = (value: string) =>
    client.transaction([
      {
        sql: `INSERT INTO synced_settings (key, value, updated_at) VALUES ('mainCurrency', ?, 0)`,
        params: [value],
      },
    ]);
  const insert = (statement: Statement) => client.transaction([statement]);
  const uses = {
    'an Account': account,
    'a deleted item': (code: string) => bin(code, '[]'),
    'the rows of a deleted item': (code: string) =>
      bin('USD', JSON.stringify([{ equivalent_currency: code }])),
    'the Main Currency': mainCurrency,
    'an Entry': (code: string) =>
      insert(createEntryStatement(testEntry({ currency: code as CurrencyCode }))),
    'an Equivalent': (code: string) =>
      insert(
        createEntryStatement(
          testEntry({
            equivalentCurrency: code as CurrencyCode,
            equivalentAmount: 1 as MinorUnits,
          }),
        ),
      ),
    'a Goal': (code: string) => insert(goalStatement(testGoal({ currency: code as CurrencyCode }))),
    'a Budget': (code: string) =>
      insert(budgetStatement(testBudget({ currency: code as CurrencyCode }))),
    'a Loan': (code: string) => insert(loanStatement(testLoan({ currency: code as CurrencyCode }))),
  };
  const spellings = [
    ['pts', 'pts'],
    ['PTS', 'pts'],
    [' pts ', 'PTS'],
    ['PTS', ' pts '],
  ];

  describe.each(spellings)('currency "%s" with money in "%s"', (currency, money) => {
    it.each(Object.entries(uses))('counts, keeps and does not delete for %s', async (_n, use) => {
      await saveCurrency(client, currency, 0, 100);
      await use(money);
      const [listed] = await listCustomCurrencies(client);
      if (listed === undefined) throw new Error('not listed');
      expect(await countCustomCurrencyUsage(client, listed.code)).toBe(1);
      await saveCurrency(client, 'ABC', 2, 200);
      expect(await stored()).toEqual([{ code: currency, exponent: 0 }]);
      await client.transaction(deleteCustomCurrencyStatements('cc-1', utcMillis(200)));
      expect(await stored()).toEqual([{ code: currency, exponent: 0 }]);
    });
  });

  it('is not locked by a title that reads like it', async () => {
    await saveCurrency(client, 'pts', 0, 100);
    await bin('USD', JSON.stringify([{ title: 'pts', name: 'PTS' }]), 'pts');
    expect(await countCustomCurrencyUsage(client, 'PTS' as CurrencyCode)).toBe(0);
    await client.transaction(deleteCustomCurrencyStatements('cc-1', utcMillis(200)));
    expect(await stored()).toEqual([]);
  });

  it('locks both rows when the capitals are stored beside it', async () => {
    await add('cc-1', 'pts', 2);
    await add('cc-2', 'PTS', 0);
    await account('PTS');
    for (const { id, updatedAt } of await listCustomCurrencies(client)) {
      await client.transaction(deleteCustomCurrencyStatements(id, updatedAt));
    }
    await saveCurrency(client, 'PTS', 4, 200);
    expect(await stored()).toEqual([
      { code: 'pts', exponent: 2 },
      { code: 'PTS', exponent: 0 },
    ]);
  });
});
