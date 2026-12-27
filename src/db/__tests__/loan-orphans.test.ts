// @vitest-environment node
import { type CategoryId, type Entry, type Loan, type LoanId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import {
  FOUR,
  planLoan,
  planOf,
  principal,
} from '../../domain/loans/__tests__/loan-fault-fixtures';
import type { DbClient, SqlValue, Statement } from '../client/db-client';
import { deleteLoanStatements } from '../repositories/loan-delete-repository';
import { listLostLoans } from '../repositories/loan-faults-repository';
import {
  type LostGroup,
  lostGroups,
  type LostRowsPlan,
  planLostRowsRemoval,
} from '../repositories/loan-orphans-repository';
import { getGroupItems } from '../repositories/recently-deleted-repository';
import {
  deleteForeverStatements,
  planRestoreGroup,
  restoreItemsStatements,
} from '../repositories/recently-deleted-restore';
import { loanStatement } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const NOW = utcMillis(9000);
const LATER = utcMillis(9500);
const CATEGORY = 'cat-groceries' as CategoryId;
const POSTED = { status: 'posted', scheduleKind: null, dueOn: null } as const;

type Row = Record<string, SqlValue>;

const loanOf = (id: string, over: Partial<Loan> = {}): Loan =>
  planLoan({ id: id as LoanId, countedCategoryId: CATEGORY, ...over });

const named = (loan: string, prefix: string, rows: readonly Entry[]): Entry[] =>
  rows.map((row) => ({ ...row, id: `${loan}-${prefix}-${row.id}` as Entry['id'], loanId: loan }));

const run = (statements: readonly Statement[]) => client.transaction([...statements]);

/** Stores a healthy Loan with its Principal and four waiting Installments. */
async function store(id: string, over: Partial<Loan> = {}): Promise<Entry[]> {
  const rows = named(id, 'own', [principal(), ...planOf(1, FOUR)]);
  await run([loanStatement(loanOf(id, over)), ...entrySeed(rows)]);
  return rows;
}

/** Deletes the Loan in the ordinary way; its group in Recently Deleted is `bin-<id>`. */
async function deleteLoan(id: string): Promise<void> {
  const rows = await store(id);
  await run(deleteLoanStatements(loanOf(id), rows, utcMillis(5000), `bin-${id}`));
}

/** The rows of `no-loan`: a save wrote a new plan while the Loan went to Recently Deleted. */
async function strand(id: string): Promise<string[]> {
  await deleteLoan(id);
  const rows = named(id, 'late', planOf(2, FOUR));
  await run(entrySeed(rows));
  return rows.map((row) => row.id);
}

async function deleteForever(id: string): Promise<void> {
  for (const item of await getGroupItems(client, `bin-${id}`)) {
    await run(deleteForeverStatements(item, utcMillis(6000)));
  }
}

const table = (name: string): Promise<Row[]> =>
  client.query<Row>(`SELECT * FROM ${name} ORDER BY id`);
const TABLES = ['entries', 'loans', 'recently_deleted', 'delete_markers', 'categories', 'accounts'];
async function stored(): Promise<Record<string, Row[]>> {
  const all: Record<string, Row[]> = {};
  for (const name of TABLES) all[name] = await table(name);
  return all;
}

const find = async () => lostGroups(await listLostLoans(client));
async function groupAt(inBin: boolean): Promise<LostGroup> {
  const group = (await find()).find((one) => one.inBin === inBin);
  if (group === undefined) throw new Error('no such group');
  return group;
}
const idsOf = (group: LostGroup) => group.rows.map((row) => row.id as string);

function written(planned: LostRowsPlan) {
  if (planned.kind !== 'write') throw new Error(planned.kind);
  return planned;
}
const plan = (seen: LostGroup, groupId = 'g1') => planLostRowsRemoval(client, seen, groupId, NOW);

const waitingOf = (id: string) =>
  client.query<Row>(
    `SELECT COUNT(*) AS n, SUM(amount) AS total FROM entries
      WHERE loan_id = ? AND kind = 'loan-payment' AND status = 'scheduled'`,
    [id],
  );

describe('Installments without a Loan', () => {
  it('finds them, moves them in one press, and the Loan then comes back whole', async () => {
    client = await openLedger([]);
    const late = await strand('l1');
    await store('other');
    expect((await find()).map((group) => [group.inBin, idsOf(group)])).toEqual([[true, late]]);

    const before = await stored();
    await run(written(await plan(await groupAt(true))).statements);
    const after = await stored();
    const isNew = (row: Row) => !late.includes(String(row.item_id ?? row.row_id ?? row.id));
    expect(after.entries).toEqual(before.entries?.filter(isNew));
    expect(after.recently_deleted?.filter(isNew)).toEqual(before.recently_deleted);
    expect(after.delete_markers?.filter(isNew)).toEqual(before.delete_markers);
    expect([after.loans, after.categories, after.accounts]).toEqual([
      before.loans,
      before.categories,
      before.accounts,
    ]);
    const items = await getGroupItems(client, 'g1');
    expect(items.map((item) => item.itemId).sort()).toEqual([...late].sort());
    expect(await find()).toEqual([]);

    const back = await planRestoreGroup(client, 'bin-l1', LATER);
    expect(back.kept).toBe(0);
    await run(back.statements);
    expect(await waitingOf('l1')).toEqual([{ n: 4, total: loanOf('l1').principal }]);

    // Restored now, they would double the plan: the check refuses all four (S5).
    expect(await planRestoreGroup(client, 'g1', LATER)).toMatchObject({ restored: 0, kept: 4 });
  });

  it('finds nothing for a deleted, a healthy and an archived Loan, nor for a Posted row', async () => {
    client = await openLedger([]);
    await deleteLoan('deleted');
    await store('healthy');
    await store('archived', { isArchived: true });
    const [first, second] = named('nowhere', 'posted', planOf(2, FOUR));
    if (first === undefined || second === undefined) throw new Error('no rows');
    await run(
      entrySeed([
        { ...first, ...POSTED },
        { ...second, ...POSTED, kind: 'loan-forgiveness' },
      ]),
    );
    expect(await find()).toEqual([]);
    expect(await plan({ inBin: false, rows: [] })).toEqual({ kind: 'nothing-to-mend' });
  });

  it('leaves the Posted rows of the same Loan, and the Loan comes back with its own rows', async () => {
    client = await openLedger([]);
    const late = await strand('l1');
    const [paid, forgiven] = named('l1', 'posted', planOf(3, FOUR));
    if (paid === undefined || forgiven === undefined) throw new Error('no rows');
    const kept: Entry[] = [
      { ...paid, ...POSTED },
      { ...forgiven, ...POSTED, kind: 'loan-forgiveness' },
    ];
    await run(entrySeed(kept));
    const before = await table('entries');
    await run(written(await plan(await groupAt(true))).statements);
    const left = before.filter((row) => !late.includes(String(row.id)));
    expect(left).toHaveLength(kept.length);
    expect(await table('entries')).toEqual(left);

    await run((await planRestoreGroup(client, 'bin-l1', LATER)).statements);
    const own = named('l1', 'own', [principal(), ...planOf(1, FOUR)]);
    expect((await table('entries')).map((row) => row.id)).toEqual(
      [...own, ...kept].map((row) => row.id).sort(),
    );
  });

  it('keeps a Loan that is gone and one in Recently Deleted apart', async () => {
    client = await openLedger([]);
    const gone = [...(await strand('gone')), ...(await strand('gone-too'))];
    await deleteForever('gone');
    await deleteForever('gone-too');
    const binned = await strand('binned');
    expect(idsOf(await groupAt(false)).sort()).toEqual([...gone].sort());

    await run(written(await plan(await groupAt(false), 'g1')).statements);
    expect((await find()).map((group) => [group.inBin, idsOf(group)])).toEqual([[true, binned]]);
    await run(written(await plan(await groupAt(true), 'g2')).statements);
    expect(await find()).toEqual([]);
    expect((await getGroupItems(client, 'g1')).map((item) => item.itemId).sort()).toEqual(
      [...gone].sort(),
    );
    expect(await getGroupItems(client, 'g2')).toHaveLength(4);
  });
});

/** What can happen between the look and the write. */
const changes: readonly (readonly [string, () => Promise<unknown>])[] = [
  [
    'one of its Loans is back',
    async () => run((await planRestoreGroup(client, 'bin-l2', LATER)).statements),
  ],
  [
    'a row was edited',
    () => run([{ sql: `UPDATE entries SET updated_at = 77 WHERE id = ?`, params: [LAST] }]),
  ],
  ['a row is gone', () => run([{ sql: `DELETE FROM entries WHERE id = ?`, params: [LAST] }])],
];
const LAST = `l2-late-${String(planOf(2, FOUR).at(-1)?.id)}`;

describe('a press that comes too late', () => {
  it.each(changes)('writes nothing when, before a kept save lands, %s', async (_name, change) => {
    client = await openLedger([]);
    await strand('l1');
    await strand('l2');
    const planned = written(await plan(await groupAt(true)));
    await change();
    const before = await stored();
    await run(planned.statements);
    expect(await stored()).toEqual(before);
  });

  it.each(changes)('is not planned when, since the look, %s', async (_name, change) => {
    client = await openLedger([]);
    await strand('l1');
    await strand('l2');
    const seen = await groupAt(true);
    await change();
    expect(await plan(seen)).toEqual({ kind: 'changed' });
  });

  it('is not planned when the Loan left Recently Deleted for good since the look', async () => {
    client = await openLedger([]);
    await strand('l1');
    const seen = await groupAt(true);
    await deleteForever('l1');
    expect(await plan(seen)).toEqual({ kind: 'changed' });
  });

  it('writes once, also when it is sent again and after the rows were restored', async () => {
    client = await openLedger([]);
    const late = await strand('l1');
    const seen = await groupAt(true);
    const { statements } = written(await plan(seen));
    await run(statements);
    const once = await stored();
    await run(statements);
    expect(await stored()).toEqual(once);
    expect(await plan(seen)).toEqual({ kind: 'nothing-to-mend' });

    const restore = await getGroupItems(client, 'g1');
    await run(restoreItemsStatements(restore, LATER));
    const restored = await stored();
    expect(idsOf(await groupAt(true))).toEqual(late);
    await run(statements);
    expect(await stored()).toEqual(restored);
    expect(await plan(await groupAt(true))).toEqual({ kind: 'changed' });
    expect((await plan(await groupAt(true), 'g2')).kind).toBe('write');
  });

  it('writes nothing at all when a later statement fails', async () => {
    client = await openLedger([]);
    await strand('l1');
    const { statements } = written(await plan(await groupAt(true)));
    const before = await stored();
    const broken = { sql: 'INSERT INTO no_such_table VALUES (1)', params: [] };
    await expect(run([...statements.slice(0, 5), broken])).rejects.toThrow();
    expect(await stored()).toEqual(before);
  });
});
