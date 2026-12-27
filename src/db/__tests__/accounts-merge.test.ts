// @vitest-environment node
import {
  type Account,
  type AccountId,
  balanceCorrectionEntry,
  buildDeleteBundle,
  type BudgetId,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  type EntryId,
  type GoalId,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { createAccountStatements, listAccounts } from '../repositories/accounts-repository';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { getLoan } from '../repositories/loans-repository';
import { getGoal } from '../repositories/goals-repository';
import { getBudget } from '../repositories/budgets-repository';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  getBinItem,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { createTransferStatements } from '../repositories/transfer-statements';
import { saveKeys } from '../save/save-keys';
import { type Database } from '../startup/start-database';
import { binned, markerRows, openBinDatabase } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';
import { seededFilters, seedReportsWith } from '../testing/saved-report-fixture';

let database: Database;

const aid = (t: string) => t as AccountId;
const eid = (t: string) => t as EntryId;
const now = (n: number) => utcMillis(n);

const makeAccount = (id: string, name = id, over: Partial<Account> = {}): Account => ({
  id: aid(id),
  name,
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

async function seedAccounts(db: Database, accounts: readonly Account[], at = 1000): Promise<void> {
  for (const account of accounts) {
    await db.tracker.write(
      saveKeys.account(account.id),
      createAccountStatements(account, null, now(at)),
    );
  }
}

describe('atomic account merge', () => {
  it('moves an Entry written after the merge plan was read, and leaves none on the deleted source', async () => {
    database = await openBinDatabase();
    const source = makeAccount('src', 'Old');
    const target = makeAccount('tgt', 'Main');
    await seedAccounts(database, [source, target]);
    const early = testEntry({ id: eid('e-early'), accountId: source.id, updatedAt: now(1000) });
    const late = testEntry({ id: eid('e-late'), accountId: source.id, updatedAt: now(1000) });
    await database.tracker.write(saveKeys.bulk('seed:early'), [createEntryStatement(early)]);

    const stmts = await mergeAccountStatements(database.client, source, target, now(4000));
    await database.tracker.write(saveKeys.bulk('seed:late'), [createEntryStatement(late)]);
    await database.tracker.write(saveKeys.accountMerge(source.id), stmts);

    expect((await getEntry(database.client, late.id))?.accountId).toBe(target.id);
    expect((await getEntry(database.client, early.id))?.accountId).toBe(target.id);
    const left = await database.client.query<{ n: number }>(
      'SELECT COUNT(*) AS n FROM entries WHERE account_id = ?',
      [source.id],
    );
    expect(left[0]?.n).toBe(0);
    expect((await listAccounts(database.client)).some((a) => a.id === source.id)).toBe(false);
    expect(await markerRows(database, 'accounts')).toEqual([
      { row_id: source.id, deleted_at: 4000 },
    ]);
  });

  it('moves a Loan written after the merge plan was read', async () => {
    database = await openBinDatabase();
    const source = makeAccount('src', 'Old');
    const target = makeAccount('tgt', 'Main');
    await seedAccounts(database, [source, target]);
    const stmts = await mergeAccountStatements(database.client, source, target, now(4000));
    const late = testLoan({ id: 'l-late' as LoanId, startMode: 'account', accountId: source.id });
    await database.tracker.write(saveKeys.bulk('seed:late'), [loanStatement(late)]);
    await database.tracker.write(saveKeys.accountMerge(source.id), stmts);

    expect((await getLoan(database.client, late.id))?.loan.accountId).toBe(target.id);
    expect((await listAccounts(database.client)).some((a) => a.id === source.id)).toBe(false);
  });

  it('repoints Loans and binned Loan and Goal items, and leaves a Goal row alone', async () => {
    database = await openBinDatabase();
    const source = makeAccount('src', 'Old');
    const target = makeAccount('tgt', 'Main');
    const third = makeAccount('other', 'Savings');
    await seedAccounts(database, [source, target, third]);
    const onSource = testLoan({
      id: 'l-src' as LoanId,
      startMode: 'account',
      accountId: source.id,
    });
    const onThird = testLoan({ id: 'l-3' as LoanId, startMode: 'account', accountId: third.id });
    const goal = testGoal();
    await database.tracker.write(saveKeys.bulk('seed:lg'), [
      loanStatement(onSource),
      loanStatement(onThird),
      goalStatement(goal),
    ]);
    const loanRow = testEntry({
      id: eid('b-loan'),
      accountId: source.id,
      loanId: onSource.id,
      kind: 'loan-principal',
      categoryId: null,
      updatedAt: now(1000),
    });
    const goalRow = testEntry({
      id: eid('b-goal'),
      accountId: source.id,
      goalId: goal.id,
      status: 'scheduled',
      updatedAt: now(1000),
    });
    const bundle = buildDeleteBundle(
      [
        {
          type: 'loan',
          loan: testLoan({ id: 'l-bin' as LoanId, startMode: 'account', accountId: source.id }),
          entries: [loanRow],
        },
        { type: 'goal', goal: testGoal({ id: 'g-bin' as GoalId }), entries: [goalRow] },
      ],
      now(2000),
      'g-lg',
    );
    await database.tracker.write(saveKeys.bulk('seed:bin'), deleteBundleStatements(bundle));

    const stmts = await mergeAccountStatements(database.client, source, target, now(4000));
    await database.tracker.write(saveKeys.accountMerge(source.id), stmts);

    expect((await getLoan(database.client, onSource.id))?.loan.accountId).toBe(target.id);
    expect((await getLoan(database.client, onThird.id))?.loan.accountId).toBe(third.id);
    const stamp = await database.client.query<{ updated_at: number }>(
      "SELECT updated_at FROM loans WHERE id = 'l-src'",
    );
    expect(stamp[0]?.updated_at).toBeGreaterThanOrEqual(4000);
    expect(await getGoal(database.client, goal.id)).toEqual(goal);

    const items = await listAllBinItems(database.client);
    const loanItem = items.find((i) => i.itemType === 'loan');
    const goalItem = items.find((i) => i.itemType === 'goal');
    expect(loanItem?.accountIds).toEqual([target.id]);
    expect(loanItem?.payload).toMatchObject({
      loan: { accountId: target.id },
      entries: [{ accountId: target.id }],
    });
    expect(goalItem?.accountIds).toEqual([target.id]);
    expect(goalItem?.payload).toMatchObject({ entries: [{ accountId: target.id }] });
  });

  it('names the accountMerge save key', () => {
    expect(saveKeys.accountMerge(aid('src'))).toBe('account-merge:src');
  });

  it('moves standard entries, balance corrections, and 3rd-account transfer halves to target with bumped updated_at', async () => {
    database = await openBinDatabase();
    const source = makeAccount('src', 'Old Checking');
    const target = makeAccount('tgt', 'Main Checking');
    const third = makeAccount('other', 'Savings');
    await seedAccounts(database, [source, target, third]);

    const std = testEntry({
      id: eid('e-std'),
      accountId: source.id,
      updatedAt: now(5000),
    });
    const correction = balanceCorrectionEntry({
      id: eid('e-corr'),
      account: source,
      direction: 'inflow',
      amount: 1200 as MinorUnits,
      occurredOn: '2026-12-10' as CivilDate,
      title: 'Count',
      now: now(1000),
    });
    const outThird = testEntry({
      id: eid('t-out'),
      accountId: source.id,
      kind: 'transfer',
      direction: 'outflow',
      categoryId: null,
      transferGroup: 'grp-3rd',
      updatedAt: now(2000),
    });
    const inThird = testEntry({
      id: eid('t-in'),
      accountId: third.id,
      kind: 'transfer',
      direction: 'inflow',
      categoryId: null,
      transferGroup: 'grp-3rd',
      updatedAt: now(2000),
    });
    const targetEntry = testEntry({
      id: eid('e-tgt'),
      accountId: target.id,
      updatedAt: now(3000),
    });

    await database.tracker.write(saveKeys.bulk('seed:entries'), [
      createEntryStatement(std),
      createEntryStatement(correction),
      ...createTransferStatements([outThird, inThird]),
      createEntryStatement(targetEntry),
    ]);

    const stmts = await mergeAccountStatements(database.client, source, target, now(4000));
    await database.tracker.write(saveKeys.accountMerge(source.id), stmts);

    const movedStd = await getEntry(database.client, std.id);
    const movedCorr = await getEntry(database.client, correction.id);
    const movedHalf = await getEntry(database.client, outThird.id);
    const keptThird = await getEntry(database.client, inThird.id);
    const keptTarget = await getEntry(database.client, targetEntry.id);

    expect(movedStd?.accountId).toBe(target.id);
    expect(movedStd?.updatedAt).toBe(5001);
    expect(movedCorr?.accountId).toBe(target.id);
    expect(movedCorr?.updatedAt).toBe(4000);
    expect(movedHalf?.accountId).toBe(target.id);
    expect(movedHalf?.updatedAt).toBe(4000);
    expect(keptThird?.accountId).toBe(third.id);
    expect(keptThird?.updatedAt).toBe(2000);
    expect(keptTarget?.accountId).toBe(target.id);
    expect(keptTarget?.updatedAt).toBe(3000);
    expect((await listAccounts(database.client)).some((a) => a.id === source.id)).toBe(false);
    expect(await markerRows(database, 'accounts')).toEqual([
      { row_id: source.id, deleted_at: 4000 },
    ]);
  });

  it('deletes both halves of live transfers between source and target in either direction with markers and no bin copy', async () => {
    database = await openBinDatabase();
    const source = makeAccount('src', 'Old Checking');
    const target = makeAccount('tgt', 'Main Checking');
    await seedAccounts(database, [source, target]);

    const s2tOut = testEntry({
      id: eid('s2t-out'),
      accountId: source.id,
      kind: 'transfer',
      direction: 'outflow',
      categoryId: null,
      transferGroup: 'g-s2t',
      updatedAt: now(2000),
    });
    const s2tIn = testEntry({
      id: eid('s2t-in'),
      accountId: target.id,
      kind: 'transfer',
      direction: 'inflow',
      categoryId: null,
      transferGroup: 'g-s2t',
      updatedAt: now(6000),
    });
    const t2sOut = testEntry({
      id: eid('t2s-out'),
      accountId: target.id,
      kind: 'transfer',
      direction: 'outflow',
      categoryId: null,
      transferGroup: 'g-t2s',
      updatedAt: now(3000),
    });
    const t2sIn = testEntry({
      id: eid('t2s-in'),
      accountId: source.id,
      kind: 'transfer',
      direction: 'inflow',
      categoryId: null,
      transferGroup: 'g-t2s',
      updatedAt: now(3000),
    });

    await database.tracker.write(saveKeys.bulk('seed:transfers'), [
      ...createTransferStatements([s2tOut, s2tIn]),
      ...createTransferStatements([t2sOut, t2sIn]),
    ]);

    const stmts = await mergeAccountStatements(database.client, source, target, now(4000));
    await database.tracker.write(saveKeys.accountMerge(source.id), stmts);

    expect(await getEntry(database.client, s2tOut.id)).toBeNull();
    expect(await getEntry(database.client, s2tIn.id)).toBeNull();
    expect(await getEntry(database.client, t2sOut.id)).toBeNull();
    expect(await getEntry(database.client, t2sIn.id)).toBeNull();
    expect(await listAllBinItems(database.client)).toEqual([]);
    expect(await markerRows(database, 'entries')).toEqual([
      { row_id: 's2t-in', deleted_at: 6001 },
      { row_id: 's2t-out', deleted_at: 4000 },
      { row_id: 't2s-in', deleted_at: 4000 },
      { row_id: 't2s-out', deleted_at: 4000 },
    ]);
  });

  it('deletes a Transfer between source and target written after the merge was planned, with markers for both halves', async () => {
    database = await openBinDatabase();
    const source = makeAccount('src', 'Old Checking');
    const target = makeAccount('tgt', 'Main Checking');
    await seedAccounts(database, [source, target]);
    const half = (id: string, accountId: AccountId, direction: 'outflow' | 'inflow') =>
      testEntry({
        id: eid(id),
        accountId,
        kind: 'transfer',
        direction,
        categoryId: null,
        transferGroup: 'g-late',
        updatedAt: now(1000),
      });
    const halves: [Entry, Entry] = [
      half('late-out', source.id, 'outflow'),
      half('late-in', target.id, 'inflow'),
    ];

    const stmts = await mergeAccountStatements(database.client, source, target, now(4000));
    await database.tracker.write(saveKeys.bulk('seed:late'), createTransferStatements(halves));
    await database.tracker.write(saveKeys.accountMerge(source.id), stmts);

    expect(await getEntry(database.client, 'late-out' as EntryId)).toBeNull();
    expect(await getEntry(database.client, 'late-in' as EntryId)).toBeNull();
    expect(await markerRows(database, 'entries')).toEqual([
      { row_id: 'late-in', deleted_at: 4000 },
      { row_id: 'late-out', deleted_at: 4000 },
    ]);
  });

  it('retires bin transfers between source and target and repoints remaining bin items', async () => {
    database = await openBinDatabase();
    const source = makeAccount('src', 'Old Checking');
    const target = makeAccount('tgt', 'Main Checking');
    const third = makeAccount('other', 'Savings');
    await seedAccounts(database, [source, target, third]);

    const binEntryId = await binned(
      database,
      testEntry({ id: eid('b-entry'), accountId: source.id, updatedAt: now(1000) }),
      2000,
      'g-entry',
    );

    const pairOut = testEntry({
      id: eid('bp-out'),
      accountId: source.id,
      kind: 'transfer',
      direction: 'outflow',
      categoryId: null,
      transferGroup: 'g-pair',
      updatedAt: now(1500),
    });
    const pairIn = testEntry({
      id: eid('bp-in'),
      accountId: target.id,
      kind: 'transfer',
      direction: 'inflow',
      categoryId: null,
      transferGroup: 'g-pair',
      updatedAt: now(1500),
    });
    const thirdOut = testEntry({
      id: eid('b3-out'),
      accountId: third.id,
      kind: 'transfer',
      direction: 'outflow',
      categoryId: null,
      transferGroup: 'g-third',
      updatedAt: now(1500),
    });
    const thirdIn = testEntry({
      id: eid('b3-in'),
      accountId: source.id,
      kind: 'transfer',
      direction: 'inflow',
      categoryId: null,
      transferGroup: 'g-third',
      updatedAt: now(1500),
    });

    await database.tracker.write(saveKeys.bulk('seed:bin-transfers'), [
      ...createTransferStatements([pairOut, pairIn]),
      ...createTransferStatements([thirdOut, thirdIn]),
    ]);

    const pairBundle = buildDeleteBundle(
      [{ type: 'transfer', halves: [pairOut, pairIn], fromName: source.name, toName: target.name }],
      now(7000),
      'g-pair-del',
    );
    const thirdBundle = buildDeleteBundle(
      [
        {
          type: 'transfer',
          halves: [thirdOut, thirdIn],
          fromName: third.name,
          toName: source.name,
        },
      ],
      now(2500),
      'g-third-del',
    );
    await database.tracker.write(saveKeys.bulk('seed:bin-delete'), [
      ...deleteBundleStatements(pairBundle),
      ...deleteBundleStatements(thirdBundle),
    ]);

    const stmts = await mergeAccountStatements(database.client, source, target, now(4000));
    await database.tracker.write(saveKeys.accountMerge(source.id), stmts);

    expect(await getBinItem(database.client, 'g-pair-del:g-pair')).toBeNull();
    expect(await markerRows(database, 'recently_deleted')).toEqual([
      { row_id: 'g-pair-del:g-pair', deleted_at: 7001 },
    ]);

    const repointedEntry = await getBinItem(database.client, binEntryId);
    expect(repointedEntry?.accountIds).toEqual([target.id]);
    expect(
      repointedEntry?.payload.type === 'entry' ? repointedEntry.payload.entry.accountId : null,
    ).toBe(target.id);
    expect(repointedEntry?.updatedAt).toBe(4000);

    const repointedThird = await getBinItem(database.client, 'g-third-del:g-third');
    expect(repointedThird?.title).toBe('Savings → Main Checking');
    expect(repointedThird?.accountIds).toEqual([third.id, target.id]);
    expect(
      repointedThird?.payload.type === 'transfer'
        ? repointedThird.payload.halves.map((h) => h.accountId)
        : [],
    ).toEqual([third.id, target.id]);
    expect(repointedThird?.updatedAt).toBe(4000);
  });

  it('moves primaryAccountId to target when source was Primary and leaves it alone otherwise', async () => {
    database = await openBinDatabase();
    const source = makeAccount('src', 'Old Checking');
    const target = makeAccount('tgt', 'Main Checking');
    const other = makeAccount('other', 'Savings');
    await seedAccounts(database, [source, target, other], 6000);

    await database.tracker.write(saveKeys.preference('primaryAccountId'), [
      setDevicePreferenceStatement('primaryAccountId', source.id),
    ]);

    const stmts = await mergeAccountStatements(database.client, source, target, now(4000));
    await database.tracker.write(saveKeys.accountMerge(source.id), stmts);

    expect(await getDevicePreference(database.client, 'primaryAccountId')).toBe(target.id);
    expect(await markerRows(database, 'accounts')).toEqual([
      { row_id: source.id, deleted_at: 6001 },
    ]);

    const stmts2 = await mergeAccountStatements(database.client, other, target, now(8000));
    await database.tracker.write(saveKeys.accountMerge(other.id), stmts2);
    expect(await getDevicePreference(database.client, 'primaryAccountId')).toBe(target.id);
  });

  it('rolls back the entire merge transaction on a forced mid-transaction failure', async () => {
    database = await openBinDatabase();
    const source = makeAccount('src', 'Old Checking');
    const target = makeAccount('tgt', 'Main Checking');
    await seedAccounts(database, [source, target], 1000);

    const entry = testEntry({ id: eid('e-1'), accountId: source.id, updatedAt: now(1000) });
    const binId = await binned(
      database,
      testEntry({ id: eid('b-1'), accountId: source.id, updatedAt: now(1000) }),
      2000,
      'g-rb',
    );
    await database.tracker.write(saveKeys.bulk('seed:rollback'), [
      createEntryStatement(entry),
      setDevicePreferenceStatement('primaryAccountId', source.id),
    ]);

    const stmts = await mergeAccountStatements(database.client, source, target, now(4000));
    const forcedFailure = {
      sql: `INSERT INTO accounts (id, name, account_type, currency, is_default, created_at, updated_at)
        VALUES (?, 'dup', 'cash', 'CAD', 0, 1, 1)`,
      params: [target.id],
    };
    const result = await database.tracker.write(saveKeys.accountMerge(source.id), [
      ...stmts,
      forcedFailure,
    ]);
    expect(result.saved).toBe(false);

    expect((await getEntry(database.client, entry.id))?.accountId).toBe(source.id);
    expect((await getBinItem(database.client, binId))?.accountIds).toEqual([source.id]);
    expect((await listAccounts(database.client)).some((a) => a.id === source.id)).toBe(true);
    expect(await markerRows(database, 'accounts')).toEqual([]);
    expect(await getDevicePreference(database.client, 'primaryAccountId')).toBe(source.id);
  });

  it('rewrites the Account list of live Budgets and of Recently Deleted Budgets, each id once', async () => {
    database = await openBinDatabase();
    const source = makeAccount('src', 'Old Checking');
    const target = makeAccount('tgt', 'Main Checking');
    await seedAccounts(database, [source, target]);
    const budget = (id: string, accountIds: string[]) =>
      testBudget({ id: id as BudgetId, accountIds: accountIds.map(aid) });
    await database.tracker.write(saveKeys.bulk('seed:budgets'), [
      budgetStatement(budget('only-src', ['src', 'other'])),
      budgetStatement(budget('both', ['src', 'tgt'])),
      budgetStatement(budget('untouched', ['other'])),
      budgetStatement(budget('all', [])),
    ]);
    const bundle = buildDeleteBundle(
      [
        {
          type: 'budget',
          budget: budget('binned', ['tgt', 'src']),
          limits: [],
          manualEntryIds: [],
          excludedEntryIds: [],
        },
      ],
      now(2000),
      'g-bud',
    );
    await database.tracker.write(saveKeys.bulk('seed:bin'), deleteBundleStatements(bundle));

    const stmts = await mergeAccountStatements(database.client, source, target, now(4000));
    await database.tracker.write(saveKeys.accountMerge(source.id), stmts);

    const ids = async (id: string) =>
      (await getBudget(database.client, id as BudgetId))?.budget.accountIds;
    expect(await ids('only-src')).toEqual(['tgt', 'other']);
    expect(await ids('both')).toEqual(['tgt']);
    expect(await ids('untouched')).toEqual(['other']);
    expect(await ids('all')).toEqual([]);
    const item = await getBinItem(database.client, 'g-bud:binned');
    expect(item?.accountIds).toEqual(['tgt']);
    expect(item?.payload).toMatchObject({ type: 'budget', budget: { accountIds: ['tgt'] } });
  });

  it('remaps the Account list of a live Saved Report, a binned one and the remembered Custom Report, each id once', async () => {
    database = await openBinDatabase();
    const source = makeAccount('src', 'Old Checking');
    const target = makeAccount('tgt', 'Main Checking');
    await seedAccounts(database, [source, target]);
    await seedReportsWith(
      (statements) => database.tracker.write(saveKeys.bulk('seed:reports'), statements),
      { accountIds: [aid('src'), aid('other'), aid('tgt')] },
    );

    const stmts = await mergeAccountStatements(database.client, source, target, now(4000));
    await database.tracker.write(saveKeys.accountMerge(source.id), stmts);

    const held = await seededFilters(database.client);
    expect(held.live.accountIds).toEqual(['tgt', 'other']);
    expect(held.bin.accountIds).toEqual(['tgt', 'other']);
    expect(held.last.accountIds).toEqual(['tgt', 'other']);
    expect(await getBinItem(database.client, 'g-bin:bin')).toMatchObject({ accountIds: [] });
  });
});
