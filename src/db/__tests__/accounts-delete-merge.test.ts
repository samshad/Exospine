// @vitest-environment node
import {
  type Account,
  type AccountId,
  buildDeleteBundle,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  createAccountStatements,
  deleteAccountStatements,
  listAccounts,
  purgeAccountBinStatements,
  undoDeleteAccountStatements,
  updateAccountStatement,
} from '../repositories/accounts-repository';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import {
  deleteBundleStatements,
  getBinItem,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { saveKeys } from '../save/save-keys';
import { migrate } from '../schema/migrate';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { firstRunSeed } from '../testing/seeds';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction(firstRunSeed('CAD' as CurrencyCode));
};

const aid = (t: string) => t as AccountId;
const newAccount = (id: string, over: Partial<Account> = {}): Account => ({
  id: aid(id),
  name: id,
  type: 'checking',
  last4: null,
  currency: 'CAD' as CurrencyCode,
  defaultBookId: null,
  colour: null,
  sortOrder: 0,
  isDefault: false,
  isClosed: false,
  ...over,
});
const now = (n: number) => utcMillis(n);

describe('saveKeys and currency lock for Recently Deleted', () => {
  it('defines accountDelete and accountPurgeDeleted save keys', async () => {
    await open();
    expect(saveKeys.accountDelete(aid('a1'))).toBe('account-delete:a1');
    expect(saveKeys.accountPurgeDeleted(aid('a1'))).toBe('account-purge:a1');
  });

  it('keeps stored currency when only Recently Deleted items reference the Account', async () => {
    await open();
    const account = newAccount('a1', { currency: 'CAD' as CurrencyCode });
    await client.transaction(createAccountStatements(account, null, now(1)));

    const deletedEntry = testEntry({
      id: 'e-bin' as EntryId,
      accountId: aid('a1'),
      currency: 'CAD' as CurrencyCode,
      updatedAt: now(2),
    });
    const bundle = buildDeleteBundle(
      [{ type: 'entry', entry: deletedEntry, categoryName: null }],
      now(3),
      'g-bin',
    );
    await client.transaction(
      bundle.items.flatMap((item) => [
        ...deleteBundleStatements({ groupId: 'g-bin', items: [item], markers: [] }),
      ]),
    );

    await client.transaction([
      updateAccountStatement(
        newAccount('a1', { name: 'Renamed', currency: 'USD' as CurrencyCode }),
        now(4),
      ),
    ]);

    const updated = (await listAccounts(client)).find((a) => a.id === 'a1');
    expect(updated?.name).toBe('Renamed');
    expect(updated?.currency).toBe('CAD');
  });

  it('allows currency change when neither entries nor recently_deleted reference the Account', async () => {
    await open();
    const account = newAccount('a2', { currency: 'CAD' as CurrencyCode });
    await client.transaction(createAccountStatements(account, null, now(1)));

    await client.transaction([
      updateAccountStatement(
        newAccount('a2', { name: 'USD Acct', currency: 'USD' as CurrencyCode }),
        now(2),
      ),
    ]);

    const updated = (await listAccounts(client)).find((a) => a.id === 'a2');
    expect(updated?.currency).toBe('USD');
  });
});

describe('deleteAccountStatements and undoDeleteAccountStatements', () => {
  it('moves an unused open non-Default Account to Recently Deleted with max(now, updatedAt + 1) marker and hands off Primary', async () => {
    await open();
    const a1 = newAccount('a1', { name: 'Chequing' });
    await client.transaction([
      ...createAccountStatements(a1, null, now(10_000)),
      setDevicePreferenceStatement('primaryAccountId', aid('a1')),
    ]);

    await client.transaction(deleteAccountStatements(a1, aid('a1'), now(5_000), 'g-del-1'));

    expect((await listAccounts(client)).some((a) => a.id === 'a1')).toBe(false);
    expect(await getDevicePreference(client, 'primaryAccountId')).toBe(DEFAULT_ACCOUNT_ID);

    const binItem = await getBinItem(client, 'g-del-1:a1');
    expect(binItem?.itemType).toBe('account');
    expect(binItem?.deletedAt).toBe(10_001);

    const markers = await client.query<{ row_id: string; deleted_at: number }>(
      "SELECT row_id, deleted_at FROM delete_markers WHERE table_name = 'accounts'",
    );
    expect(markers).toEqual([{ row_id: 'a1', deleted_at: 10_001 }]);
  });

  it('undoes Account delete and restores Primary when still on Default, and skips Primary if changed', async () => {
    await open();
    const a1 = newAccount('a1', { name: 'Chequing' });
    const a2 = newAccount('a2', { name: 'Savings' });
    await client.transaction([
      ...createAccountStatements(a1, null, now(1)),
      ...createAccountStatements(a2, null, now(2)),
      setDevicePreferenceStatement('primaryAccountId', aid('a1')),
    ]);

    await client.transaction(deleteAccountStatements(a1, aid('a1'), now(100), 'g-del-2'));
    const item = await getBinItem(client, 'g-del-2:a1');
    if (item === null) throw new Error('expected bin item');

    await client.transaction(undoDeleteAccountStatements(item, aid('a1'), now(200)));
    expect((await listAccounts(client)).some((a) => a.id === 'a1')).toBe(true);
    expect(await getBinItem(client, 'g-del-2:a1')).toBeNull();
    expect(await getDevicePreference(client, 'primaryAccountId')).toBe('a1');

    // Now delete again, user picks a2 as Primary during Undo window, then Undo runs:
    await client.transaction(deleteAccountStatements(a1, aid('a1'), now(300), 'g-del-3'));
    await client.transaction([setDevicePreferenceStatement('primaryAccountId', aid('a2'))]);
    const item2 = await getBinItem(client, 'g-del-3:a1');
    if (item2 === null) throw new Error('expected bin item');

    await client.transaction(undoDeleteAccountStatements(item2, aid('a1'), now(400)));
    expect((await listAccounts(client)).some((a) => a.id === 'a1')).toBe(true);
    expect(await getDevicePreference(client, 'primaryAccountId')).toBe('a2');
  });

  it('does not delete the Default Account', async () => {
    await open();
    const def = (await listAccounts(client)).find((a) => a.isDefault);
    if (def === undefined) throw new Error('expected default account');

    await client.transaction(deleteAccountStatements(def, def.id, now(100), 'g-def'));
    expect((await listAccounts(client)).some((a) => a.isDefault)).toBe(true);
    expect(await listAllBinItems(client)).toEqual([]);
  });
});

describe('purgeAccountBinStatements', () => {
  it('deletes entries and Transfers whole for the Account and writes max(now, updatedAt + 1) markers for every item and Transfer half', async () => {
    await open();
    const a1 = newAccount('a1');
    const a2 = newAccount('a2');
    await client.transaction([
      ...createAccountStatements(a1, null, now(1)),
      ...createAccountStatements(a2, null, now(2)),
    ]);

    const e1 = testEntry({ id: 'e1' as EntryId, accountId: aid('a1'), updatedAt: now(20_000) });
    const t1 = testEntry({
      id: 't1' as EntryId,
      accountId: aid('a1'),
      kind: 'transfer',
      direction: 'outflow',
      transferGroup: 'tg-1',
      updatedAt: now(25_000),
    });
    const t2 = testEntry({
      id: 't2' as EntryId,
      accountId: aid('a2'),
      kind: 'transfer',
      direction: 'inflow',
      transferGroup: 'tg-1',
      updatedAt: now(30_000),
    });
    const eOther = testEntry({
      id: 'e-other' as EntryId,
      accountId: aid('a2'),
      updatedAt: now(5_000),
    });

    const b1 = buildDeleteBundle([{ type: 'entry', entry: e1, categoryName: null }], now(3), 'g1');
    const b2 = buildDeleteBundle(
      [{ type: 'transfer', halves: [t1, t2], fromName: 'a1', toName: 'a2' }],
      now(4),
      'g2',
    );
    const b3 = buildDeleteBundle(
      [{ type: 'entry', entry: eOther, categoryName: null }],
      now(5),
      'g3',
    );
    await client.transaction([
      ...deleteBundleStatements({ groupId: 'g1', items: b1.items, markers: [] }),
      ...deleteBundleStatements({ groupId: 'g2', items: b2.items, markers: [] }),
      ...deleteBundleStatements({ groupId: 'g3', items: b3.items, markers: [] }),
    ]);

    const items = await listAllBinItems(client);
    await client.transaction(purgeAccountBinStatements(aid('a1'), items, now(10_000)));

    const remaining = await listAllBinItems(client);
    expect(remaining.map((i) => i.itemId)).toEqual(['e-other']);

    const binMarkers = await client.query<{ row_id: string; deleted_at: number }>(
      "SELECT row_id, deleted_at FROM delete_markers WHERE table_name = 'recently_deleted' ORDER BY row_id",
    );
    expect(binMarkers).toEqual([
      { row_id: 'g1:e1', deleted_at: 20_002 },
      { row_id: 'g2:tg-1', deleted_at: 30_002 },
    ]);

    const entryMarkers = await client.query<{ row_id: string; deleted_at: number }>(
      "SELECT row_id, deleted_at FROM delete_markers WHERE table_name = 'entries' ORDER BY row_id",
    );
    expect(entryMarkers).toEqual([
      { row_id: 'e1', deleted_at: 20_001 },
      { row_id: 't1', deleted_at: 25_001 },
      { row_id: 't2', deleted_at: 30_001 },
    ]);
  });
});
