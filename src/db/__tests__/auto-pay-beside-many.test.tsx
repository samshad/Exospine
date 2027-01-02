/**
 * Auto-pay with more than one thing to pay while one bill is made newer under it (QA facts R2-1, 2,
 * 3 and 7): every due one is paid once and counted as stored. Today is 10 Dec 2026.
 */
import {
  type AccountId,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  type GoalId,
  utcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { createLoanStatements } from '../repositories/loan-writes-repository';
import { testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { testLoan } from '../testing/loan-fixture';
import {
  type Beside,
  expectHeldBack,
  line,
  openBeside,
  withNeighbour,
} from './helpers/auto-pay-beside';
import { date, INSTALLMENTS } from './loan-action-setup';
import { amountOf, bill } from './schedule-fixtures';

const rent = (dueOn = '2026-12-05', over: Partial<Entry> = {}) =>
  bill('e1', dueOn, { title: 'Bill', amount: amountOf(4500), ...over });

const paid = (title: string, amount: number, on: string) => line(title, 'posted', amount, on);
const waits = (title: string, amount: number, on: string) => line(title, 'scheduled', amount, on);

/** The answer, the money, a second run that pays nothing, and nothing left unsaved. */
async function expectPaidOnce(app: Beside, stored: string[], today = '2026-12-10') {
  expect(await app.money()).toEqual(stored);
  expect(await app.run(today)).toEqual({ paid: 0, goalStops: 0 });
  expect(await app.money()).toEqual(stored);
  expect(app.unsaved()).toBe(0);
}

describe('a run with one bill held back', () => {
  it('of two due bills pays both and counts two', async () => {
    const app = await openBeside([
      rent(),
      bill('e2', '2026-12-06', { title: 'Gym', amount: amountOf(2000) }),
    ]);
    const answer = await app.beside(app.edit('e1', { title: 'Rent' }));

    expect(app.writes.length).toBeGreaterThan(1);
    // The other bill is stored by the first write of the run; the edited one is left waiting.
    expect(app.writes[1]).toContain(waits('Rent', 4500, '2026-12-05'));
    expect(answer).toEqual({ paid: 2, goalStops: 0 });
    await expectPaidOnce(
      app,
      withNeighbour(
        paid('Rent', 4500, '2026-12-05'),
        waits('Rent', 4500, '2027-01-05'),
        paid('Gym', 2000, '2026-12-06'),
        waits('Gym', 2000, '2027-01-06'),
      ),
    );
  });

  it('of a Series three periods behind pays 5 Oct, 5 Nov and 5 Dec, and one waits', async () => {
    const app = await openBeside([rent('2026-10-05')]);
    const answer = await app.beside(app.edit('e1', { title: 'Rent' }));

    expectHeldBack(app);
    expect(answer).toEqual({ paid: 3, goalStops: 0 });
    await expectPaidOnce(
      app,
      withNeighbour(
        paid('Rent', 4500, '2026-10-05'),
        paid('Rent', 4500, '2026-11-05'),
        paid('Rent', 4500, '2026-12-05'),
        waits('Rent', 4500, '2027-01-05'),
      ),
    );
  });

  it.each(['t-out', 't-in'])(
    'of a Transfer with only %s made newer pays both halves, with one next pair',
    async (half) => {
      const { id: _id, ...plan } = rent();
      const shared = { ...plan, kind: 'transfer' as const, title: 'Move' };
      const app = await openBeside(
        testTransfer('t', DEFAULT_ACCOUNT_ID, 'sav' as AccountId, shared),
      );
      // Stamped after anything the run read or planned, as a write that lands now.
      const later = String(Date.now() + 60_000);
      const answer = await app.beside(
        app.change(`UPDATE entries SET updated_at = ${later} WHERE id = '${half}'`),
      );

      expectHeldBack(app);
      expect(answer).toEqual({ paid: 1, goalStops: 0 });
      const into = { account: 'sav', direction: 'inflow' };
      await expectPaidOnce(
        app,
        withNeighbour(
          paid('Move', 4500, '2026-12-05'),
          waits('Move', 4500, '2027-01-05'),
          line('Move', 'posted', 4500, '2026-12-05', into),
          line('Move', 'scheduled', 4500, '2027-01-05', into),
        ),
      );
    },
  );

  it('pays the due Installment beside it once, and three still wait', async () => {
    let n = 0;
    const loan = createLoanStatements(
      testLoan(INSTALLMENTS),
      date('2026-12-01'),
      () => `s${String((n += 1))}` as EntryId,
      utcMillis(1),
    );
    const app = await openBeside([rent('2027-01-05')], loan);
    const loanRows = async () =>
      app.database.client.query<Record<string, string | number | null>>(
        `SELECT status, amount, direction, account_id, occurred_on FROM entries
         WHERE loan_id = 'loan-1' AND kind = 'loan-payment' ORDER BY occurred_on`,
      );
    const answer = await app.beside(app.edit('e1', { title: 'Rent' }), '2027-01-20');

    expect(app.writes.length).toBeGreaterThan(1);
    expect(app.writes[1]).toContain(waits('Rent', 4500, '2027-01-05'));
    expect(answer).toEqual({ paid: 2, goalStops: 0 });
    // 1000.00 lent from no Account (02 §4.8: payments are Inflow, without an Account) in four
    // Installments of 250.00 from 10 Jan 2027: only the first is due.
    const installments = ['01-10 posted', '02-10 scheduled', '03-10 scheduled', '04-10 scheduled'];
    const expected = installments.map((one) => {
      const [on, status] = one.split(' ');
      const occurred_on = `2027-${String(on)}`;
      return { status, amount: 25000, direction: 'inflow', account_id: null, occurred_on };
    });
    expect(await loanRows()).toEqual(expected);
    const stored = await app.money();
    expect(stored.filter((row) => row.includes(' 4500 '))).toEqual([
      paid('Rent', 4500, '2027-01-05'),
      waits('Rent', 4500, '2027-02-05'),
    ]);
    // The bill twice, four Installments, the row of the money lent if any, and the neighbour.
    await expectPaidOnce(app, stored, '2027-01-20');
    expect(await loanRows()).toEqual(expected);
  });
});

const goal = testGoal({ id: 'g1' as GoalId });
const inflow = { direction: 'inflow' };

/** 600.00 of the 1000.00 Goal is saved; a Contribution of 500.00 is due 5 Dec. */
const openGoal = () => {
  const row = rent('2026-12-05', {
    title: 'Save',
    amount: amountOf(50000),
    goalId: goal.id,
    direction: 'inflow',
  });
  const before = bill('done', '2026-06-01', {
    title: 'Saved',
    goalId: goal.id,
    direction: 'inflow',
    amount: amountOf(60000),
    status: 'posted',
    scheduleKind: null,
    dueOn: null,
    repeatEvery: null,
    repeatUnit: null,
    seriesId: null,
    seriesDay: null,
  });
  return openBeside([before, row], [goalStatement(goal)]);
};
const done = line('Saved', 'posted', 60000, '2026-06-01', { direction: 'inflow', due: null });

describe('a Goal stop on the held-back Contribution', () => {
  it('is counted once: paid, and no next one', async () => {
    const app = await openGoal();
    const answer = await app.beside(app.edit('e1', { title: 'Put by' }));

    expectHeldBack(app);
    expect(answer).toEqual({ paid: 1, goalStops: 1 });
    await expectPaidOnce(
      app,
      withNeighbour(done, line('Put by', 'posted', 50000, '2026-12-05', inflow)),
    );
  });

  it('is not counted when the edit lowers the amount to 300.00: one next waits', async () => {
    const app = await openGoal();
    const answer = await app.beside(app.edit('e1', { amount: amountOf(30000) }));

    expectHeldBack(app);
    expect(answer).toEqual({ paid: 1, goalStops: 0 });
    await expectPaidOnce(
      app,
      withNeighbour(
        done,
        line('Save', 'posted', 30000, '2026-12-05', inflow),
        line('Save', 'scheduled', 30000, '2027-01-05', inflow),
      ),
    );
  });
});
