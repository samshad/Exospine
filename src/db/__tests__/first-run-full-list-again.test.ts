// @vitest-environment node
import { type CurrencyCode, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import { startDatabase } from '..';
import type { DbClient } from '../client/db-client';
import { listAccounts } from '../repositories/accounts-repository';
import { listCategories, updateCategoryStatements } from '../repositories/categories-repository';
import { confirmMainCurrencyStatements } from '../repositories/first-run-repository';
import { getMainCurrency } from '../repositories/settings-repository';
import { migrate } from '../schema/migrate';
import { createMemoryClient, createMemoryStorage, firstRunSeed, fixedOwnership } from '../testing';
import { openFakeDrive } from '../testing/fake-drive';
import { createFakeLoginPort } from '../testing/fake-login-port';

const BDT = 'BDT' as CurrencyCode;
const CAD = 'CAD' as CurrencyCode;
let client: DbClient;

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
};

const newPerson = async () => {
  await open();
  await client.transaction(confirmMainCurrencyStatements(BDT, utcMillis(1000)));
  return listCategories(client);
};

const storedRows = () => client.query('SELECT * FROM categories ORDER BY id');

afterEach(async () => {
  await client.close();
});

describe('Plan B4: a second press, and a failed save', () => {
  it('gets nothing twice and keeps a renamed Category when pressed again later', async () => {
    const pets = (await newPerson()).find((c) => c.name === 'Pets' && c.parentId === null);
    if (pets === undefined) throw new Error('no Pets');
    await client.transaction(
      updateCategoryStatements({ ...pets, name: 'Our animals' }, utcMillis(1500)),
    );
    const before = await storedRows();

    await client.transaction(confirmMainCurrencyStatements(CAD, utcMillis(2000)));

    expect(await storedRows()).toEqual(before);
    const after = await listCategories(client);
    expect(after).toHaveLength(272);
    expect(after.find((c) => c.id === pets.id)?.name).toBe('Our animals');
    expect(after.filter((c) => c.name === 'Pets')).toEqual([]);
    expect(await listAccounts(client)).toHaveLength(1);
  });

  it('has nothing stored when one Subcategory cannot be saved', async () => {
    await open();
    await client.query(`CREATE TRIGGER fail_one BEFORE INSERT ON categories
      WHEN NEW.name = 'Vet' BEGIN SELECT RAISE(ABORT, 'disk says no'); END`);

    await expect(
      client.transaction(confirmMainCurrencyStatements(BDT, utcMillis(1000))),
    ).rejects.toThrow('disk says no');

    expect(await getMainCurrency(client)).toBeNull();
    expect(await listAccounts(client)).toEqual([]);
    expect(await listCategories(client)).toEqual([]);
  });
});

describe('R25: a person who set up before the full list', () => {
  /** The app's own start on the saved database. */
  const startApp = async (image?: Uint8Array) => {
    const memory = await createMemoryClient(image);
    client = memory;
    const result = await startDatabase({
      checkSupport: () => Promise.resolve({ ok: true, value: true }),
      ownership: fixedOwnership(),
      openClient: () => Promise.resolve(memory),
      requestPersistence: () => Promise.resolve(),
      storage: createMemoryStorage(),
      login: createFakeLoginPort(),
      drive: openFakeDrive,
    });
    expect(result.kind).toBe('ready');
    return memory;
  };

  it('opens the app again and finds the old 12, nothing added, renamed or moved', async () => {
    const first = await startApp();
    await first.transaction(firstRunSeed(CAD));
    const before = await storedRows();
    const image = first.exportImage();
    await first.close();

    await startApp(image);

    expect(await storedRows()).toEqual(before);
    const names = (await listCategories(client)).map((c) => c.name);
    expect(names).toHaveLength(12);
    expect(names).toContain('Utilities');
    expect(names).not.toContain('Bills and Utilities');
  });
});
