// @vitest-environment node
import {
  buildDeleteBundle,
  type CategoryId,
  type Entry,
  type Loan,
  type LoanId,
  type SetOption,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import { m } from '../../domain/loans/__tests__/loan-fixtures';
import {
  FOUR,
  paid,
  planLoan,
  planOf,
  principal,
} from '../../domain/loans/__tests__/loan-fault-fixtures';
import type { DbClient, SqlValue, Statement } from '../client/db-client';
import { loanEditStatements, readLoanEdit } from '../repositories/loan-save-repository';
import { holds, installmentWasPaid } from '../repositories/loan-guards';
import { listLoanFaults } from '../repositories/loan-faults-repository';
import {
  type LoanRepairPlan,
  loanRepairUndoState,
  planLoanRepair,
  planLoanRepairUndo,
  readLoanRepair,
  repairInBin,
} from '../repositories/loan-repair-repository';
import { deleteBundleStatements, getGroupItems } from '../repositories/recently-deleted-repository';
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

const LOAN = 'l1' as LoanId;
const NOW = utcMillis(9000);
const CATEGORY = 'cat-groceries' as CategoryId;
const LATER = ['02-15', '03-15', '04-15', '05-15'];

type Row = Record<string, SqlValue>;

const loanWith = (over: Partial<Loan> = {}): Loan =>
  planLoan({ id: LOAN, countedCategoryId: CATEGORY, ...over });

/** The Loan with its Principal and `rows`, and another Loan with the same rows under other ids. */
async function open(rows: readonly Entry[], over: Partial<Loan> = {}) {
  client = await openLedger([]);
  const all = [principal(), ...rows].map((row) => ({ ...row, loanId: LOAN }));
  await client.transaction([
    loanStatement(loanWith(over)),
    ...entrySeed(all),
    loanStatement(loanWith({ ...over, id: 'other' as LoanId })),
    ...entrySeed(all.map((row) => ({ ...row, id: `o-${row.id}` as Entry['id'], loanId: 'other' }))),
  ]);
}

const table = (name: string): Promise<Row[]> =>
  client.query<Row>(`SELECT * FROM ${name} ORDER BY id`);
const stored = async () => ({
  entries: await table('entries'),
  loans: await table('loans'),
  bin: await table('recently_deleted'),
  markers: await table('delete_markers'),
});

async function optionAt(index = 0): Promise<SetOption> {
  const option = (await readLoanRepair(client, LOAN))?.choice.options[index];
  if (option === undefined) throw new Error('no way out');
  return option;
}

const plan = (seen: SetOption, groupId = 'g1') =>
  planLoanRepair(client, { loanId: LOAN, seen }, groupId, NOW);

function written(planned: LoanRepairPlan) {
  if (planned.kind !== 'write') throw new Error(planned.kind);
  return planned;
}

const run = (statements: readonly Statement[]) => client.transaction([...statements]);
const idsOf = (rows: readonly Row[]) => rows.map((row) => row.id);

/** Presses way out `index` and checks every stored row against the ones before. */
async function press(index = 0) {
  const before = await stored();
  const seen = await optionAt(index);
  const planned = written(await plan(seen));
  await run(planned.statements);
  const after = await stored();
  const gone = seen.goes.rows.map((row) => row.id as string);
  expect(after.entries).toEqual(before.entries.filter((row) => !gone.includes(String(row.id))));
  expect(after.bin.map((item) => item.item_id).sort()).toEqual([...gone].sort());
  expect(after.bin.every((item) => item.group_id === 'g1')).toBe(true);
  expect(after.markers.map((marker) => marker.row_id).sort()).toEqual([...gone].sort());
  const terms = seen.terms && {
    installment_count: seen.terms.installmentCount,
    first_due_date: seen.terms.firstDueDate,
    updated_at: 9000,
  };
  expect(after.loans).toEqual(
    before.loans.map((row) => (row.id === LOAN ? { ...row, ...terms } : row)),
  );
  const left = after.entries.filter((row) => row.loan_id === LOAN);
  expect([...planned.undo.rowsLeft].map(({ id, updatedAt }) => [id, updatedAt]).sort()).toEqual(
    left.map((row) => [row.id, row.updated_at]).sort(),
  );
  expect(planned.undo.loanUpdatedAt).toBe(after.loans.find((row) => row.id === LOAN)?.updated_at);
  expect(planned.undo.oldTerms === null).toBe(terms === null);
  expect((await readLoanRepair(client, LOAN)) === null).toBe(true);
  return { gone, planned, after };
}

const SAME = [...planOf(1, FOUR), ...planOf(2, FOUR)];
const DIFFERENT = [...planOf(1, FOUR), ...planOf(2, LATER)];
const small = { amount: m(20000) };
const fourSmall = [1, 2, 3, 4].map((n) => paid(`p${String(n)}`, { amount: m(5000) }));
const EIGHT = [...fourSmall, ...planOf(1, FOUR, small), ...planOf(2, FOUR, small)];

describe('the press on a doubled Loan', () => {
  it.each([
    ['A1, the same plan twice', SAME, 0, 'w-2-'],
    ['A2, paid out of the older set', [paid('p'), ...SAME.slice(1)], 0, 'w-2-'],
    ['A2, paid out of the newer set', [paid('p'), ...SAME.filter((_, i) => i !== 4)], 0, 'w-1-'],
    ['A3, the older set stays', DIFFERENT, 0, 'w-2-'],
    ['A3, the newer set stays', DIFFERENT, 1, 'w-1-'],
    [
      'A4, one set only can stay',
      [paid('p'), ...planOf(1, FOUR.slice(1)), ...planOf(2, LATER)],
      0,
      'w-2-',
    ],
  ])('%s', async (_name, rows, index, goes) => {
    await open(rows);
    const { gone } = await press(index);
    expect(gone.every((id) => id.startsWith(goes))).toBe(true);
  });

  it('sets the count to 8 after four small payments, and Edit loan then saves', async () => {
    await open(EIGHT);
    const { planned, after } = await press();
    expect(after.loans.find((row) => row.id === LOAN)?.installment_count).toBe(8);
    expect(planned.undo.oldTerms).toEqual({ installmentCount: 4, firstDueDate: '2027-01-10' });
    const basis = await readLoanEdit(client, LOAN);
    if (basis?.read.startRow == null) throw new Error('no loan');
    const wish = {
      loan: { ...basis.read.sums.loan, name: 'New name' },
      startOn: basis.read.startRow.occurredOn,
    };
    const env = { groupId: 'e', nextId: () => 'new' as Entry['id'], now: utcMillis(9500) };
    await run(loanEditStatements(basis, wish, env));
    const loan = (await table('loans')).find((row) => row.id === LOAN);
    expect([loan?.name, loan?.installment_count]).toEqual(['New name', 8]);
  });
});

describe('the press writes nothing', () => {
  /** What the person saw on a Loan that could be mended. */
  async function seenOn(rows: readonly Entry[], over: Partial<Loan> = {}) {
    await open(rows, over);
    return optionAt();
  }

  it('when no set is safe to remove (A5), or the Loan refuses the new terms', async () => {
    const seen = await seenOn(SAME);
    await run([
      {
        sql: `UPDATE entries SET status = 'posted' WHERE id IN ('w-1-2027-01-10', 'w-2-2027-02-10')`,
      },
    ]);
    expect((await readLoanRepair(client, LOAN))?.choice.kind).toBe('none');
    expect((await plan(seen)).kind).toBe('changed');
    await client.close();
    const wasFine = await seenOn(EIGHT);
    await run([{ sql: `UPDATE loans SET name = ''` }]);
    expect((await readLoanRepair(client, LOAN))?.choice.kind).toBe('none');
    expect((await plan(wasFine)).kind).toBe('changed');
  });

  it('when the Loan is whole already, or is gone', async () => {
    const seen = await seenOn(SAME);
    await run(written(await plan(seen, 'first')).statements);
    expect((await plan(seen)).kind).toBe('nothing-to-mend');
    await run([{ sql: `DELETE FROM loans WHERE id = 'l1'` }]);
    expect((await plan(seen)).kind).toBe('nothing-to-mend');
  });

  it.each([
    [
      'a row that stays has another stamp',
      `UPDATE entries SET updated_at = updated_at + 1 WHERE id = 'w-1-2027-02-10'`,
    ],
    [
      'a row that goes has another stamp',
      `UPDATE entries SET updated_at = updated_at + 1 WHERE id = 'w-2-2027-02-10'`,
    ],
    ['the Principal row is gone', `DELETE FROM entries WHERE id = 'principal'`],
    ['the terms would be others', `UPDATE loans SET installment_count = 5 WHERE id = 'l1'`],
  ])('when, since the person looked, %s', async (_name, sql) => {
    const seen = await seenOn(SAME);
    await run([{ sql }]);
    expect((await plan(seen)).kind).toBe('changed');
  });

  it.each([
    [
      'a payment',
      `UPDATE entries SET status = 'posted', updated_at = 50 WHERE id = 'w-2-2027-01-10'`,
    ],
    [
      'an edit of a row that goes',
      `UPDATE entries SET amount = 1, updated_at = 50 WHERE id = 'w-2-2027-03-10'`,
    ],
    ['an edit of the Loan', `UPDATE loans SET name = 'x', updated_at = 50 WHERE id = 'l1'`],
    ['an added row', `UPDATE entries SET loan_id = 'l1' WHERE id = 'o-principal'`],
    ['an archive', `UPDATE loans SET is_archived = 1, updated_at = 50 WHERE id = 'l1'`],
  ])('when %s lands between the read and the write', async (_name, sql) => {
    const seen = await seenOn(EIGHT);
    const { statements, landed } = written(await plan(seen));
    await run([{ sql }]);
    const before = await stored();
    await run(statements);
    expect(await stored()).toEqual(before);
    expect(await holds(client, landed)).toBe(false);
  });

  it('when a statement in the middle fails', async () => {
    const seen = await seenOn(EIGHT);
    const { statements } = written(await plan(seen));
    const before = await stored();
    const broken = [...statements.slice(0, 5), { sql: 'INSERT INTO no_table VALUES (1)' }];
    await expect(run([...broken, ...statements.slice(5)])).rejects.toThrow();
    expect(await stored()).toEqual(before);
  });

  it('when the batch is sent again, also after the person restored the rows (R9)', async () => {
    const seen = await seenOn(EIGHT);
    const { statements, landed } = written(await plan(seen));
    await run(statements);
    const mended = await stored();
    expect(await repairInBin(client, 'g1')).toBe(true);
    await run(statements);
    expect(await stored()).toEqual(mended);
    const restore = await getGroupItems(client, 'g1');
    await run(restoreItemsStatements(restore, utcMillis(9100)));
    const restored = await stored();
    expect(idsOf(restored.entries)).toHaveLength(mended.entries.length + 4);
    await run(statements);
    expect(await stored()).toEqual(restored);
    expect(await repairInBin(client, 'g1')).toBe(false);
    expect(await holds(client, landed)).toBe(true);
  });

  it('when the group id was used before a restore, also with a payment in between', async () => {
    await run(written(await plan(await seenOn(SAME))).statements);
    const restore = await getGroupItems(client, 'g1');
    await run(restoreItemsStatements(restore, utcMillis(9100)));
    const seen = await optionAt();
    const [again, fresh] = [await plan(seen), await plan(seen, 'g2')];
    await run([
      {
        sql: `UPDATE entries SET status = 'posted', updated_at = 9150 WHERE id = 'w-2-2027-03-10'`,
      },
    ]);
    const before = await stored();
    for (const one of [again, fresh]) await run(one.kind === 'write' ? one.statements : []);
    expect(await stored()).toEqual(before);
    expect([again.kind, fresh.kind]).toEqual(['changed', 'write']);
  });
});

describe('the Undo of the press', () => {
  const UNDO_AT = utcMillis(9100);
  const CASES = [
    ['with a change of terms', EIGHT],
    ['without a change of terms', SAME],
  ] as const;

  /** A Loan before and after the press that removed the set `w-2-`, and what its Undo rests on. */
  async function pressed(rows: readonly Entry[]) {
    await open(rows);
    const before = await stored();
    const { statements, undo } = written(await plan(await optionAt()));
    await run(statements);
    return { before, after: await stored(), undo };
  }
  type Undo = Awaited<ReturnType<typeof pressed>>['undo'];

  async function undoPlan(undo: Undo) {
    const planned = await planLoanRepairUndo(client, undo, UNDO_AT);
    if (planned.kind !== 'write') throw new Error(planned.kind);
    return planned.statements;
  }

  const without = (rows: readonly Row[], ids: readonly string[]) =>
    rows.map((row) => (ids.includes(String(row.id)) ? { ...row, updated_at: null } : row));

  it.each(CASES)('puts the rows and the terms back, %s (R8)', async (_name, rows) => {
    const { before, undo } = await pressed(rows);
    expect(await loanRepairUndoState(client, undo)).toBe('waiting');
    await run(await undoPlan(undo));
    const now = await stored();
    const back = undo.rowsGone.map(({ id }) => id as string);
    expect(back).toHaveLength(4);
    expect(without(now.entries, back)).toEqual(without(before.entries, back));
    const loans = undo.oldTerms === null ? [] : [LOAN];
    expect(without(now.loans, loans)).toEqual(without(before.loans, loans));
    expect(now.bin).toEqual([]);
    expect(await loanRepairUndoState(client, undo)).toBe('undone');
    expect((await planLoanRepairUndo(client, undo, UNDO_AT)).kind).toBe('undone');
    expect(idsOf((await optionAt()).goes.rows.map(({ id }) => ({ id }))).sort()).toEqual(
      [...back].sort(),
    );
  });

  const EVENTS = [
    [
      'a payment',
      `UPDATE entries SET status = 'posted', updated_at = 9050 WHERE id = 'w-1-2027-01-10'`,
    ],
    [
      'a payment that settles the Loan',
      `UPDATE entries SET status = 'posted', amount = 100000, updated_at = 9050 WHERE id = 'w-1-2027-01-10'`,
    ],
    [
      'an edit of a row',
      `UPDATE entries SET amount = 1, updated_at = 9050 WHERE id = 'w-1-2027-03-10'`,
    ],
    [
      'an Installment added by hand',
      `UPDATE entries SET loan_id = 'l1', created_at = 9050, updated_at = 9050 WHERE id = 'o-w-1-2027-01-10'`,
    ],
    ['another currency', `UPDATE loans SET currency = 'EUR', updated_at = 9050 WHERE id = 'l1'`],
    [
      'the other side',
      `UPDATE loans SET direction = 'borrowed', updated_at = 9050 WHERE id = 'l1'`,
    ],
    ['an archive', `UPDATE loans SET is_archived = 1, updated_at = 9050 WHERE id = 'l1'`],
    ['a delete of the Loan', `DELETE FROM loans WHERE id = 'l1'`],
  ] as const;

  describe.each(CASES)('%s, writes nothing', (_case, rows) => {
    it.each(EVENTS)('after %s before its read', async (_name, sql) => {
      const { undo } = await pressed(rows);
      await run([{ sql }]);
      const before = await stored();
      const planned = await planLoanRepairUndo(client, undo, UNDO_AT);
      if (planned.kind === 'write') await run(planned.statements);
      expect(await stored()).toEqual(before);
      expect(planned.kind).toBe('changed');
    });

    it.each(EVENTS)('after %s between its read and its write', async (_name, sql) => {
      const { undo } = await pressed(rows);
      const statements = await undoPlan(undo);
      await run([{ sql }]);
      const before = await stored();
      await run(statements);
      expect(await stored()).toEqual(before);
      expect(await loanRepairUndoState(client, undo)).toBe('changed');
    });

    it('when a payment lands between the check and the plan, by the guard alone', async () => {
      const { undo } = await pressed(rows);
      const pay = { sql: EVENTS[0][1] };
      let paidAt = 0;
      const racing: DbClient = {
        ...client,
        query: async (sql, params) => {
          if (sql.includes('WHERE group_id = ? ORDER BY') && paidAt === 0) {
            paidAt = 1;
            await run([pay]);
          }
          return client.query(sql, params);
        },
      };
      const planned = await planLoanRepairUndo(racing, undo, UNDO_AT);
      const before = await stored();
      if (planned.kind === 'write') await run(planned.statements);
      expect(await stored()).toEqual(before);
      expect([paidAt, planned.kind === 'undone']).toEqual([1, false]);
    });

    it('when a statement in the middle fails', async () => {
      const { undo, after } = await pressed(rows);
      const statements = await undoPlan(undo);
      for (const at of [1, 5, statements.length - 1]) {
        const broken = [
          ...statements.slice(0, at),
          { sql: 'INSERT INTO no_table VALUES (1)' },
          ...statements.slice(at),
        ];
        await expect(run(broken)).rejects.toThrow();
      }
      expect(await stored()).toEqual(after);
      expect(await loanRepairUndoState(client, undo)).toBe('waiting');
    });

    it('when it is sent again, also after a second press', async () => {
      const { undo } = await pressed(rows);
      const statements = await undoPlan(undo);
      await run(statements);
      const undone = await stored();
      await run(statements);
      expect(await stored()).toEqual(undone);
      await run(written(await plan(await optionAt(), 'g2')).statements);
      const again = await stored();
      await run(statements);
      expect(await stored()).toEqual(again);
    });

    it.each(['restored', 'deleted forever'])('when one removed row was %s by hand', async (how) => {
      const { undo } = await pressed(rows);
      const late = await undoPlan(undo);
      const [item] = await getGroupItems(client, 'g1');
      if (item === undefined) throw new Error('no item');
      await run(
        how === 'restored'
          ? restoreItemsStatements([item], utcMillis(9050))
          : deleteForeverStatements(item, utcMillis(9050)),
      );
      const before = await stored();
      expect((await planLoanRepairUndo(client, undo, UNDO_AT)).kind).toBe('changed');
      await run(late);
      expect(await stored()).toEqual(before);
    });
  });

  it('is not said to be done before the press was written', async () => {
    await open(SAME);
    const { undo } = written(await plan(await optionAt()));
    expect(await loanRepairUndoState(client, undo)).toBe('changed');
  });

  it.each([
    ['deleted again', `DELETE FROM entries WHERE id = 'w-2-2027-02-10'`],
    ['off the Loan', `UPDATE entries SET loan_id = 'other' WHERE id = 'w-2-2027-02-10'`],
  ])('is not said to be done any more when a row that came back is %s', async (_name, sql) => {
    const { undo } = await pressed(SAME);
    await run(await undoPlan(undo));
    await run([{ sql }]);
    expect(await loanRepairUndoState(client, undo)).toBe('changed');
  });

  it.each(EVENTS)('after a press with the clock set back, %s still stops it', async (_n, sql) => {
    await open(DIFFERENT);
    await run([{ sql: `UPDATE entries SET updated_at = 20000 WHERE id LIKE 'w-1-%'` }]);
    const { statements, undo } = written(await plan(await optionAt()));
    await run(statements);
    await run([{ sql }]);
    const changed = await stored();
    expect((await planLoanRepairUndo(client, undo, UNDO_AT)).kind).toBe('changed');
    expect(await stored()).toEqual(changed);
  });

  // The delete is stamped no earlier than the rows that stay, or the Undo takes them for a new plan.
  it.each([
    ['the older set stayed', EIGHT, 0],
    ['the newer set stayed', DIFFERENT, 1],
    ['the newer set stayed beside a payment', [paid('p'), ...SAME.filter((_, i) => i !== 4)], 0],
  ])('comes back whole after a press with the clock set back, %s', async (_name, rows, index) => {
    await open(rows);
    await run([
      { sql: 'UPDATE entries SET updated_at = 20000 + 10 * created_at' },
      { sql: 'UPDATE loans SET updated_at = 20000' },
    ]);
    const { entries } = await stored();
    const { statements, undo } = written(await plan(await optionAt(index)));
    await run(statements);
    await run(await undoPlan(undo));
    const now = await stored();
    const back = undo.rowsGone.map(({ id }) => id as string);
    expect(without(now.entries, back)).toEqual(without(entries, back));
  });

  // The payment's own time on their markers would say that it paid them.
  it('leaves no removed Installment that counts as paid, with the clock behind a payment', async () => {
    await open(EIGHT);
    await run([
      { sql: `UPDATE entries SET created_at = 20000, updated_at = 20000 WHERE id = 'p4'` },
    ]);
    const { statements, undo } = written(await plan(await optionAt()));
    await run(statements);
    const paidOnes = undo.rowsGone.map(({ id }) => holds(client, installmentWasPaid(LOAN, id)));
    expect(await Promise.all(paidOnes)).toEqual([false, false, false, false]);
  });

  it('goes the way of an Undo: Restore is refused until the other set is deleted', async () => {
    await pressed(SAME);
    expect((await planRestoreGroup(client, 'g1', UNDO_AT)).restored).toBe(0);
    const basis = await readLoanEdit(client, LOAN);
    const waiting = planOf(1, FOUR).map((entry) => ({ ...entry, loanId: LOAN }));
    const targets = waiting.map((entry) => ({ type: 'entry' as const, entry, categoryName: null }));
    await run(deleteBundleStatements(buildDeleteBundle(targets, utcMillis(9050), 'hand')));
    const restore = await planRestoreGroup(client, 'g1', UNDO_AT);
    expect(restore.restored).toBe(4);
    await run(restore.statements);
    expect(await listLoanFaults(client, LOAN)).toEqual([]);
    const [sum] = await client.query<{ n: number }>(
      `SELECT SUM(amount) AS n FROM entries WHERE loan_id = 'l1' AND status = 'scheduled'`,
    );
    expect(sum?.n).toBe(basis?.read.sums.loan.principal);
  });
});
