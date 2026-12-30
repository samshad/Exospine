/** Plan §4 and §10 (QB1): what Combine keeps, and joining after a Restore or an Erase All Data. */
import { afterEach, describe, expect, it } from 'vitest';

import { utcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { insertMarkerStatement } from '../repositories/marker-statements';
import { setCycleStartDayStatement } from '../repositories/settings-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import {
  dataOf,
  entries,
  entryIds,
  entryStatement,
  holdings,
  uploadedIds,
} from './helpers/sync-data';
import { createWorld, type Device } from './helpers/sync-devices';
import { accountIds, accountsNamed, twoCurrencies } from './helpers/sync-join-data';
import {
  backupOf,
  deviceEpochs,
  epochMarker,
  joinChoice,
  noticeKinds,
  restoreOn,
  safetyFiles,
} from './helpers/sync-scenarios';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** A second merge on both Devices changes nothing. */
async function stands(a: Device, b: Device) {
  const first = [await holdings(a), await holdings(b)];
  expect(first[0]).toEqual(first[1]);
  await world.settle();
  expect([await holdings(a), await holdings(b)]).toEqual(first);
}

const rename = (table: string, id: string, name: string, at: number): Statement => ({
  sql: `UPDATE ${table} SET name = ?, updated_at = ? WHERE id = ?`,
  params: [name, at, id],
});

describe('§4 Combine: Drive wins', () => {
  it('for settings, Home, the Default Account and Starter Categories, though older', async () => {
    const named = (who: string, at: number, day: number) => [
      rename('books', 'home', `${who} home`, at),
      rename('accounts', 'default', `${who} cash`, at),
      rename('categories', 'cat-other-expense', `${who} other`, at),
      setCycleStartDayStatement(day, utcMillis(at)),
    ];
    const a = await world.device({ seed: named('Drive', 2000, 5) });
    const b = await world.device({ seed: [entryStatement('tea'), ...named('Local', 9000, 9)] });
    expect(noticeKinds(b)).toEqual(['join-choice']);

    expect(await b.database.sync.combine()).toEqual({ kind: 'done' });
    await world.settle();

    for (const device of [a, b]) {
      const names = await device.query(`SELECT name FROM books WHERE id = 'home'
        UNION ALL SELECT name FROM accounts WHERE id = 'default'
        UNION ALL SELECT name FROM categories WHERE id = 'cat-other-expense'`);
      expect(names.map((row) => row.name)).toEqual(['Drive home', 'Drive cash', 'Drive other']);
      const day = await device.query(
        `SELECT value FROM synced_settings WHERE key = 'cycleStartDay'`,
      );
      expect(day.map((row) => String(row.value))).toEqual(['5']);
      expect(await entryIds(device)).toEqual(['tea']);
    }
    await stands(a, b);
  });
});

const FUTURE = 4_000_000_000_000;
const driveMarker = insertMarkerStatement({
  id: 'gone-usd',
  tableName: 'accounts',
  rowId: 'default_USD',
  deletedAt: utcMillis(FUTURE),
});
const heldUsd = [
  accountStatement(testAccount({ id: 'default_USD' as never, currency: 'USD' as never })),
  {
    sql: `UPDATE accounts SET updated_at = ? WHERE id = 'default_USD'`,
    params: [FUTURE],
  },
];

describe('§4 two Default Accounts in different currencies', () => {
  it.each([
    ['a clock that is right', [], []],
    ['a Drive marker newer than now, the Account not held here', [driveMarker], []],
    ['a Drive marker newer than now, the Account held here', [driveMarker], heldUsd.slice(0, 1)],
    ['a held Account stamped above now', [], heldUsd],
  ])('everything follows to default_USD, no amount changes: %s', async (_, onA, onB) => {
    const { a, b } = await twoCurrencies(world, onA, onB);
    const before = await accountsNamed(b);

    expect(await b.database.sync.combine()).toEqual({ kind: 'done' });
    await world.settle();
    await world.settle();

    const moved = (text: string) => text.replaceAll('"default"', '"default_USD"');
    for (const device of [a, b]) {
      expect(await accountIds(device)).toEqual(['default', 'default_USD']);
      // §4: Drive wins for Main Currency; `a` is the CAD one.
      const main = await device.query(
        `SELECT value FROM synced_settings WHERE key = 'mainCurrency'`,
      );
      expect(main.map((row) => row.value)).toEqual(['CAD']);
      const after = await accountsNamed(device);
      expect(after.entries).toEqual([
        { id: 'rent', account_id: 'default', currency: 'CAD', amount: 1200 },
        { id: 'tea', account_id: 'default_USD', currency: 'USD', amount: 1300 },
      ]);
      expect(after.loan).toEqual(['default_USD', 100000]);
      expect(after.budget).toEqual(['["default_USD"]', 60000]);
      expect(after.report).toContain('"default_USD"');
      expect(after.bin).toEqual(['["default_USD"]']);
      expect(after.rows).toBe(moved(before.rows));
    }
    const primary = await b.query(
      `SELECT value FROM device_preferences WHERE key = 'primaryAccountId'`,
    );
    expect(primary.map((row) => row.value)).toEqual(['default_USD']);
    await stands(a, b);
  });
});

describe('§10 Replace on a Drive without an epoch marker', () => {
  it('takes what Drive has and keeps its own in the Safety Backup', async () => {
    const { a, b } = await joinChoice(world);

    expect(await b.database.sync.replace()).toEqual({ kind: 'done' });
    await world.settle();

    expect(epochMarker(world.drive)).toEqual([]);
    for (const device of [a, b]) {
      expect(await entries(device)).toEqual([{ id: 'rent', title: 'rent', amount: 1100 }]);
    }
    const copies = safetyFiles(world.drive);
    expect(copies.map((file) => file.properties.reason)).toEqual(['replace']);
    expect(dataOf(copies[0]?.text ?? '').entries).toMatchObject([{ id: 'tea', amount: 1200 }]);
    await stands(a, b);
  });
});

const ANSWERS = [
  ['combine', ['old', 'tea']],
  ['replace', ['old']],
] as const;

describe('§10 joining after a Restore or an Erase All Data', () => {
  it.each(ANSWERS)('%s after a Restore takes its epoch and restoreId', async (answer, ids) => {
    const a = await world.device({ seed: [entryStatement('old')] });
    const backup = await backupOf(a);
    await restoreOn(a, backup);
    const b = await world.device({ seed: [entryStatement('tea')] });

    expect(await b.database.sync[answer]()).toEqual({ kind: 'done' });
    await world.settle();

    const marker = epochMarker(world.drive)[0];
    expect(marker?.epoch).toBe(1);
    const place = { epoch: '1', restoreId: marker?.restoreId };
    expect(deviceEpochs(world.drive)).toEqual([place, place]);
    for (const device of [a, b]) expect(await entryIds(device)).toEqual(ids);
    await stands(a, b);
  });

  it.each(ANSWERS)(
    '%s after an Erase All Data, on a Drive that had only the marker',
    async (answer, ids) => {
      const gone = await world.device({ seed: [entryStatement('erased')] });
      await gone.database.sync.eraseAll();
      await gone.quiet();
      expect(world.drive.files().map((file) => file.name)).toEqual(['v1-epoch.json']);

      const a = await world.device({ seed: [entryStatement('old')] });
      expect(a.status().notices).toEqual([]);
      expect(await uploadedIds(world.drive, a)).toEqual(['old']);
      const b = await world.device({ seed: [entryStatement('tea')] });
      expect(await b.database.sync[answer]()).toEqual({ kind: 'done' });
      await world.settle();

      const marker = epochMarker(world.drive)[0];
      expect(marker).toMatchObject({ epoch: 1, erasedEpoch: 1 });
      const place = { epoch: '1', restoreId: marker?.restoreId };
      expect(deviceEpochs(world.drive)).toEqual([place, place]);
      for (const device of [a, b]) expect(await entryIds(device)).toEqual(ids);
      await stands(a, b);
    },
  );
});

describe('§13 Reload with a question open', () => {
  it('join-choice asks again and nothing was changed', async () => {
    const { b } = await joinChoice(world);
    await b.restart();

    expect(noticeKinds(b)).toEqual(['join-choice']);
    expect(await entryIds(b)).toEqual(['tea']);
    expect(await b.database.sync.combine()).toEqual({ kind: 'done' });
  });
});
