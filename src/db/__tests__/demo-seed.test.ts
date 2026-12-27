// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { type CurrencyCode, utcMillis } from '@/domain';

import type { DbClient } from '../client/db-client';
import { seedDemoData } from '../dev/demo-seed';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { confirmMainCurrencyStatements } from '../repositories/first-run-repository';
import { getMainCurrency } from '../repositories/settings-repository';
import { migrate } from '../schema/migrate';
import { createSaveTracker } from '../save/save-tracker';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';

let client: DbClient;

beforeEach(async () => {
  client = await createMemoryClient();
  await migrate(client);
});
afterEach(async () => {
  await client.close();
});

async function seed() {
  const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
  await seedDemoData(client, tracker);
}

const count = async (table: string, where = '1 = 1') =>
  (await client.query<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`))[0]?.n;

describe('demo seed', () => {
  it('confirms CAD and stores Accounts, a Business Book and Categories with Subcategories', async () => {
    await seed();
    expect(await getMainCurrency(client)).toBe('CAD');
    const accounts = await listAccounts(client);
    expect(accounts.filter((a) => a.isClosed).map((a) => a.name)).toEqual(['Old Savings']);
    expect(accounts.some((a) => a.currency === 'EUR')).toBe(true);
    expect(accounts.some((a) => a.last4 === '4821')).toBe(true);
    expect((await listBooks(client)).some((b) => b.kind === 'business')).toBe(true);
    expect(
      (await listCategories(client)).filter((c) => c.parentId !== null).length,
    ).toBeGreaterThan(2);
  });

  it('stores about fifteen Entries including a Refund, a Transfer, an Equivalent and a Balance Correction', async () => {
    await seed();
    expect(await count('entries')).toBeGreaterThanOrEqual(15);
    expect(await count('entries', "kind = 'transfer'")).toBe(2);
    expect(await count('entries', "kind = 'balance-correction'")).toBe(1);
    expect(await count('entries', 'equivalent_amount IS NOT NULL')).toBe(1);
    expect(
      await count(
        'entries',
        "kind = 'standard' AND direction = 'inflow' AND category_id = 'cat-dining-out'",
      ),
    ).toBe(1);
    expect(await count('entries', "account_id = 'demo-acc-old'")).toBeGreaterThanOrEqual(2);
  });

  it('writes nothing the second time', async () => {
    await seed();
    const before = await count('entries');
    await seed();
    expect(await count('entries')).toBe(before);
    expect(await count('accounts')).toBe(5);
  });

  it('leaves a database that has been through first run as it is', async () => {
    await client.transaction(confirmMainCurrencyStatements('EUR' as CurrencyCode, utcMillis(1)));
    await seed();
    expect(await getMainCurrency(client)).toBe('EUR');
    expect(await count('entries')).toBe(0);
  });
});
