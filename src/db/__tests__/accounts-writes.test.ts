// @vitest-environment node
import {
  type Account,
  type AccountId,
  balanceCorrectionEntry,
  type AccountClosePlan,
  type CivilDate,
  type CurrencyCode,
  buildDeleteBundle,
  DEFAULT_ACCOUNT_ID,
  EMPTY_CLOSE_PLAN,
  type Entry,
  type EntryId,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  type CloseBefore,
  closeAccountStatements,
  undoCloseStatements,
} from '../repositories/account-close-statements';
import {
  createAccountStatements,
  listAccounts,
  reorderAccountsStatements,
  updateAccountStatement,
} from '../repositories/accounts-repository';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { getEntry } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  getGroupItems,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { restoreItemsStatements } from '../repositories/recently-deleted-restore';
import { migrate } from '../schema/migrate';
import { saveKeys } from '../save/save-keys';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { entrySeed, firstRunSeed } from '../testing/seeds';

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

describe('account writes', () => {
  it('names the save keys', async () => {
    await open();
    expect(saveKeys.account(aid('a'))).toBe('account:a');
    expect(saveKeys.accountOrder).toBe('accounts:order');
  });

  it('creates an Account last, with a starting correction in the same batch', async () => {
    await open();
    const a = newAccount('a', { name: 'Chequing' });
    const starting = balanceCorrectionEntry({
      id: 'e-start' as EntryId,
      account: a,
      direction: 'inflow',
      amount: 5000 as MinorUnits,
      occurredOn: '2026-12-12' as CivilDate,
      title: '',
      now: now(5),
    });
    await client.transaction(createAccountStatements(a, starting, now(5)));
    await client.transaction(createAccountStatements(newAccount('b'), null, now(6)));
    const list = await listAccounts(client);
    expect(list.map((x) => [x.id, x.sortOrder])).toEqual([
      [DEFAULT_ACCOUNT_ID, 0],
      ['a', 1],
      ['b', 2],
    ]);
    expect((await getEntry(client, starting.id))?.kind).toBe('balance-correction');
    const rows = await client.query<{ n: number }>('SELECT COUNT(*) AS n FROM entries');
    expect(rows[0]?.n).toBe(1);
  });

  it('updates the editor fields and keeps the currency once used', async () => {
    await open();
    await client.transaction(createAccountStatements(newAccount('a'), null, now(1)));
    await client.transaction([
      updateAccountStatement(
        newAccount('a', { name: 'New', currency: 'USD' as CurrencyCode, colour: 3 }),
        now(2),
      ),
    ]);
    let a = (await listAccounts(client)).find((x) => x.id === 'a');
    expect([a?.name, a?.currency, a?.colour]).toEqual(['New', 'USD', 3]);
    await client.transaction(entrySeed([testEntry({ accountId: aid('a') })]));
    await client.transaction([
      updateAccountStatement(
        newAccount('a', { name: 'Newer', currency: 'EUR' as CurrencyCode }),
        now(3),
      ),
    ]);
    a = (await listAccounts(client)).find((x) => x.id === 'a');
    expect([a?.name, a?.currency]).toEqual(['Newer', 'USD']);
  });

  it('reorders only the changed Accounts', async () => {
    await open();
    await client.transaction(createAccountStatements(newAccount('a'), null, now(1)));
    await client.transaction(createAccountStatements(newAccount('b'), null, now(2)));
    const current = await listAccounts(client);
    const stmts = reorderAccountsStatements(current, [aid('default'), aid('b'), aid('a')], now(3));
    expect(stmts).toHaveLength(2);
    await client.transaction(stmts);
    expect((await listAccounts(client)).map((x) => x.id)).toEqual(['default', 'b', 'a']);
  });

  it('closes, moves Primary, and undoes it when still untouched', async () => {
    await open();
    await client.transaction(createAccountStatements(newAccount('a'), null, now(1)));
    const a = (await listAccounts(client)).find((x) => x.id === 'a');
    if (a === undefined) throw new Error('missing');
    await client.transaction([setDevicePreferenceStatement('primaryAccountId', 'a')]);
    await client.transaction(closeAccountStatements(a, aid('a'), EMPTY_CLOSE_PLAN, now(0), 'g'));
    expect((await listAccounts(client)).find((x) => x.id === 'a')?.isClosed).toBe(true);
    expect(await getDevicePreference(client, 'primaryAccountId')).toBe('default');
    await client.transaction(undoCloseStatements(aid('a'), aid('a'), EMPTY_CLOSE_PLAN, [], now(0)));
    expect((await listAccounts(client)).find((x) => x.id === 'a')?.isClosed).toBe(false);
    expect(await getDevicePreference(client, 'primaryAccountId')).toBe('a');
    const stamp = await client.query<{ updated_at: number }>(
      "SELECT updated_at FROM accounts WHERE id = 'a'",
    );
    expect(stamp[0]?.updated_at).toBe(3);
  });

  it('keeps a Primary picked during the Undo window', async () => {
    await open();
    await client.transaction(createAccountStatements(newAccount('a'), null, now(1)));
    await client.transaction(createAccountStatements(newAccount('b'), null, now(1)));
    const a = (await listAccounts(client)).find((x) => x.id === 'a');
    if (a === undefined) throw new Error('missing');
    await client.transaction([setDevicePreferenceStatement('primaryAccountId', 'a')]);
    await client.transaction(closeAccountStatements(a, aid('a'), EMPTY_CLOSE_PLAN, now(2), 'g'));
    await client.transaction([setDevicePreferenceStatement('primaryAccountId', 'b')]);
    await client.transaction(undoCloseStatements(aid('a'), aid('a'), EMPTY_CLOSE_PLAN, [], now(3)));
    expect((await listAccounts(client)).find((x) => x.id === 'a')?.isClosed).toBe(false);
    expect(await getDevicePreference(client, 'primaryAccountId')).toBe('b');
  });

  it('leaves Primary alone when the closed Account was not Primary', async () => {
    await open();
    await client.transaction(createAccountStatements(newAccount('a'), null, now(1)));
    await client.transaction(createAccountStatements(newAccount('b'), null, now(1)));
    const a = (await listAccounts(client)).find((x) => x.id === 'a');
    if (a === undefined) throw new Error('missing');
    await client.transaction([setDevicePreferenceStatement('primaryAccountId', 'b')]);
    await client.transaction(closeAccountStatements(a, aid('b'), EMPTY_CLOSE_PLAN, now(2), 'g'));
    await client.transaction([setDevicePreferenceStatement('primaryAccountId', 'default')]);
    await client.transaction(undoCloseStatements(aid('a'), aid('b'), EMPTY_CLOSE_PLAN, [], now(3)));
    expect(await getDevicePreference(client, 'primaryAccountId')).toBe('default');
  });

  it('leaves Primary unset when none was set before the close', async () => {
    await open();
    await client.transaction(createAccountStatements(newAccount('a'), null, now(1)));
    const a = (await listAccounts(client)).find((x) => x.id === 'a');
    if (a === undefined) throw new Error('missing');
    await client.transaction(closeAccountStatements(a, null, EMPTY_CLOSE_PLAN, now(2), 'g'));
    expect((await listAccounts(client)).find((x) => x.id === 'a')?.isClosed).toBe(true);
    await client.transaction(undoCloseStatements(aid('a'), null, EMPTY_CLOSE_PLAN, [], now(9)));
    expect(await getDevicePreference(client, 'primaryAccountId')).toBeNull();
    expect((await listAccounts(client)).find((x) => x.id === 'a')?.isClosed).toBe(false);
  });

  it('never closes the Default Account', async () => {
    await open();
    const [cash] = await listAccounts(client);
    if (cash === undefined) throw new Error('missing');
    await client.transaction(closeAccountStatements(cash, null, EMPTY_CLOSE_PLAN, now(5), 'g'));
    expect((await listAccounts(client))[0]?.isClosed).toBe(false);
  });

  describe('close with a plan', () => {
    const wait = (id: string, over: Partial<Entry> = {}): Entry =>
      testEntry({ id: id as EntryId, status: 'scheduled', ...over });

    async function setup() {
      await open();
      await client.transaction(createAccountStatements(newAccount('a'), null, now(1)));
      await client.transaction(createAccountStatements(newAccount('b'), null, now(1)));
      const [out, into] = testTransfer('t', aid('a'), aid('default'), { status: 'scheduled' });
      const rows = [wait('mv', { accountId: aid('a') }), wait('st', { accountId: aid('a') })];
      await client.transaction(entrySeed([...rows, out, into]));
      const account = (await listAccounts(client)).find((x) => x.id === 'a');
      if (account === undefined) throw new Error('x');
      const plan: AccountClosePlan = {
        moves: [{ ids: [eid('mv')], from: aid('a'), to: aid('b') }],
        stops: [[out, into]],
      };
      return { account, plan };
    }
    const eid = (t: string) => t as EntryId;
    const where = async (id: string) => (await getEntry(client, eid(id)))?.accountId ?? null;

    it('writes the close, the moves and the stops together (story 118)', async () => {
      const { account, plan } = await setup();
      await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
      expect((await listAccounts(client)).find((x) => x.id === 'a')?.isClosed).toBe(true);
      expect(await where('mv')).toBe('b');
      expect(await where('st')).toBe('a');
      expect(await getEntry(client, eid('t-out'))).toBeNull();
      expect(await getEntry(client, eid('t-in'))).toBeNull();
      const items = await getGroupItems(client, 'g1');
      expect(items.map((i) => i.itemType)).toEqual(['transfer']);
      expect(items[0]?.payload.type === 'transfer' && items[0].payload.halves).toHaveLength(2);
    });

    it('titles a stopped Transfer with the Account names', async () => {
      const { account, plan } = await setup();
      const names = {
        categoryName: () => null,
        accountName: (id: string | null) => `n-${String(id)}`,
      };
      await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1', names));
      expect((await getGroupItems(client, 'g1'))[0]?.title).toBe('n-a → n-default');
    });

    it('moves only a row still waiting where it was', async () => {
      const { account, plan } = await setup();
      await client.transaction([
        { sql: "UPDATE entries SET status = 'posted' WHERE id = 'mv'", params: [] },
      ]);
      await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
      expect(await where('mv')).toBe('a');
    });

    it('leaves a row paid since the plan where it is, moves and stops alike, and Undo leaves it', async () => {
      const { account, plan } = await setup();
      await client.transaction([
        {
          sql: "UPDATE entries SET status = 'posted' WHERE id IN ('mv', 't-out', 't-in')",
          params: [],
        },
      ]);
      await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
      expect(await where('mv')).toBe('a');
      expect(await getEntry(client, eid('t-out'))).not.toBeNull();
      expect(await getEntry(client, eid('t-in'))).not.toBeNull();
      const items = await getGroupItems(client, 'g1');
      expect(items).toEqual([]);
      await client.transaction(undoCloseStatements(aid('a'), null, plan, items, now(6)));
      expect(await where('mv')).toBe('a');
      expect((await getEntry(client, eid('t-out')))?.status).toBe('posted');
    });

    it('stops neither half of a Transfer when one half was paid since the plan', async () => {
      const { account, plan } = await setup();
      // A pair with two Statuses, as an older file can hold it. A checked write never makes one of a
      // pair that waits; the Undo of the payment of one waiting half puts such a pair back.
      await client.transaction(
        [{ sql: "UPDATE entries SET status = 'posted' WHERE id = 't-in'", params: [] }],
        { unchecked: true },
      );
      await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
      expect(await getEntry(client, eid('t-out'))).not.toBeNull();
      expect(await getEntry(client, eid('t-in'))).not.toBeNull();
      expect(await getGroupItems(client, 'g1')).toEqual([]);
    });

    it('stops a single waiting Entry only while it is still waiting', async () => {
      const { account } = await setup();
      const st = await getEntry(client, eid('st'));
      if (st === null) throw new Error('x');
      const plan: AccountClosePlan = { moves: [], stops: [[st]] };
      await client.transaction([
        { sql: "UPDATE entries SET status = 'posted' WHERE id = 'st'", params: [] },
      ]);
      await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
      expect(await where('st')).toBe('a');
      expect(await getGroupItems(client, 'g1')).toEqual([]);
    });

    it('reverses the close, the moves and the stops once (story 119)', async () => {
      const { account, plan } = await setup();
      await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
      const items = await getGroupItems(client, 'g1');
      await client.transaction(undoCloseStatements(aid('a'), null, plan, items, now(6)));
      expect((await listAccounts(client)).find((x) => x.id === 'a')?.isClosed).toBe(false);
      expect(await where('mv')).toBe('a');
      expect(await getEntry(client, eid('t-out'))).not.toBeNull();
      expect(await getEntry(client, eid('t-in'))).not.toBeNull();
      expect(await getGroupItems(client, 'g1')).toEqual([]);
    });

    it("stamps the stop's bin item from the live rows, so Undo restores it (newer than its markers)", async () => {
      const { account, plan } = await setup();
      await client.transaction([
        { sql: "UPDATE entries SET updated_at = 5000 WHERE id IN ('t-out', 't-in')", params: [] },
      ]);
      await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
      const markers = await client.query<{ deleted_at: number }>(
        "SELECT deleted_at FROM delete_markers WHERE row_id IN ('t-out', 't-in')",
      );
      const items = await getGroupItems(client, 'g1');
      expect(items).toHaveLength(1);
      expect(markers.length).toBe(2);
      for (const marker of markers)
        expect(items[0]?.deletedAt).toBeGreaterThanOrEqual(marker.deleted_at);
      await client.transaction(undoCloseStatements(aid('a'), null, plan, items, now(6)));
      expect(await getEntry(client, eid('t-out'))).not.toBeNull();
      expect(await getEntry(client, eid('t-in'))).not.toBeNull();
    });

    it('does not move a row back that was moved on since', async () => {
      const { account, plan } = await setup();
      await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
      await client.transaction([
        { sql: "UPDATE entries SET account_id = 'default' WHERE id = 'mv'", params: [] },
      ]);
      await client.transaction(undoCloseStatements(aid('a'), null, plan, [], now(6)));
      expect(await where('mv')).toBe('default');
    });
    describe('what points at the closing Account', () => {
      const loanId = 'loan-1' as LoanId;
      const installment = (id: string, day: string, over: Partial<Entry> = {}) =>
        testEntry({
          id: id as EntryId,
          kind: 'loan-payment',
          loanId,
          accountId: aid('a'),
          status: 'scheduled',
          occurredOn: `2027-01-${day}` as CivilDate,
          ...over,
        });
      const loanAccount = async () =>
        (await client.query<{ account_id: string | null }>('SELECT account_id FROM loans'))[0]
          ?.account_id;
      const seedLoan = async (rows: Entry[], on = 'a') => {
        await open();
        for (const id of ['a', 'b', 'c'])
          await client.transaction(createAccountStatements(newAccount(id), null, now(1)));
        await client.transaction([
          loanStatement(testLoan({ id: loanId, accountId: aid(on), startMode: 'account' })),
          ...entrySeed(rows),
        ]);
        const account = (await listAccounts(client)).find((x) => x.id === 'a');
        if (account === undefined) throw new Error('x');
        return account;
      };
      const loansOnA = { goalItems: [], loanIds: [loanId], closedAt: now(5), books: [] };
      const move = (to: string, ...ids: string[]) => ({
        ids: ids as EntryId[],
        from: aid('a'),
        to: aid(to),
      });

      it('moves the Loan with its Installments to the one target', async () => {
        const account = await seedLoan([installment('i1', '05'), installment('i2', '06')]);
        const plan: AccountClosePlan = { moves: [move('b', 'i1', 'i2')], stops: [] };
        await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
        expect(await loanAccount()).toBe('b');
        await client.transaction(undoCloseStatements(aid('a'), null, plan, [], now(6), loansOnA));
        expect(await loanAccount()).toBe('a');
      });

      it('follows the soonest Installment when they went to two targets', async () => {
        const account = await seedLoan([installment('i1', '05'), installment('i2', '20')]);
        const plan: AccountClosePlan = {
          moves: [move('c', 'i2'), move('b', 'i1')],
          stops: [],
        };
        await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
        expect(await loanAccount()).toBe('b');
        await client.transaction(undoCloseStatements(aid('a'), null, plan, [], now(6), loansOnA));
        expect(await loanAccount()).toBe('a');
      });

      it('leaves the Loan on the closed Account when no Installment moved', async () => {
        const i1 = installment('i1', '05');
        const account = await seedLoan([i1]);
        const plan: AccountClosePlan = { moves: [], stops: [[i1]] };
        await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
        expect(await loanAccount()).toBe('a');
      });

      it('keeps a Loan already on the target there on Undo', async () => {
        const account = await seedLoan([installment('i1', '05')], 'b');
        const plan: AccountClosePlan = { moves: [move('b', 'i1')], stops: [] };
        await client.transaction(closeAccountStatements(account, null, plan, now(5), 'g1'));
        expect(await loanAccount()).toBe('b');
        const before = { goalItems: [], loanIds: [], closedAt: now(5), books: [] };
        await client.transaction(undoCloseStatements(aid('a'), null, plan, [], now(6), before));
        expect(await loanAccount()).toBe('b');
      });

      const goal = testGoal();
      const goalEntry = (id: string, account: string, status: Entry['status'] = 'scheduled') =>
        testEntry({ id: id as EntryId, accountId: aid(account), goalId: goal.id, status });
      const binGoal = async () => {
        const account = await seedLoan([]);
        const rows = [goalEntry('g-mine', 'a'), goalEntry('g-paid', 'a', 'posted')];
        const all = [...rows, goalEntry('g-other', 'b')];
        await client.transaction([goalStatement(goal), ...entrySeed(all)]);
        const bundle = buildDeleteBundle([{ type: 'goal', goal, entries: all }], now(3), 'gd');
        await client.transaction(deleteBundleStatements(bundle));
        const before = {
          goalItems: await listAllBinItems(client),
          loanIds: [],
          closedAt: now(5),
          books: [],
        };
        await client.transaction(
          closeAccountStatements(account, null, EMPTY_CLOSE_PLAN, now(5), 'g1', undefined, before),
        );
        return before;
      };
      const undo = (before: CloseBefore) =>
        client.transaction(
          undoCloseStatements(aid('a'), null, EMPTY_CLOSE_PLAN, [], now(6), before),
        );

      it('takes the waiting Entries of a binned Goal off the closing Account and Undo puts them back', async () => {
        const before = await binGoal();
        const [after] = await listAllBinItems(client);
        expect(after?.payload.type === 'goal' && after.payload.entries.map((e) => e.id)).toEqual([
          'g-paid',
          'g-other',
        ]);
        await undo(before);
        const [restored] = await listAllBinItems(client);
        expect(restored?.payload).toEqual(before.goalItems[0]?.payload);
        expect(restored?.accountIds).toEqual(before.goalItems[0]?.accountIds);
      });

      it('keeps a Goal item edited in the bin after the close, instead of writing the old one back', async () => {
        const before = await binGoal();
        await client.transaction([
          {
            sql: "UPDATE recently_deleted SET title = 'Renamed', updated_at = 9 WHERE id = ?",
            params: [before.goalItems[0]?.id ?? ''],
          },
        ]);
        await undo(before);
        const [kept] = await listAllBinItems(client);
        expect(kept?.title).toBe('Renamed');
        expect(kept?.payload.type === 'goal' && kept.payload.entries.map((e) => e.id)).toEqual([
          'g-paid',
          'g-other',
        ]);
      });

      it('does not bring back a Goal item restored before the Undo', async () => {
        const before = await binGoal();
        await client.transaction(restoreItemsStatements(await listAllBinItems(client), now(6)));
        await undo(before);
        expect(await listAllBinItems(client)).toEqual([]);
        expect(await getEntry(client, 'g-mine' as EntryId)).toBeNull();
      });
    });
  });
});
