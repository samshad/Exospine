// @vitest-environment jsdom
/**
 * #704: an older import could save a Goal on the outgoing half of an "add" only. It counts nothing,
 * and its own file must not bring it back as a take-out.
 */
import { encodeEntriesCsv, goalSaved, type MinorUnits } from '@/domain';
import { describe, expect, it } from 'vitest';

import { testTransfer } from '../testing/entry-fixture';
import { CHEQUING, SAVINGS } from './csv-import-setup';
import { CARS, type GoalApp, goalOfApp, openGoalApp, put } from './goal-csv-setup';

const amount = (n: number) => n as MinorUnits;
const [OUT, IN] = testTransfer('old', CHEQUING, SAVINGS, { goalId: CARS, amount: amount(2500) });
const OLD = [OUT, { ...IN, goalId: null }];
const BACK = testTransfer('back', SAVINGS, CHEQUING, {
  goalId: CARS,
  goalTakesOut: true,
  amount: amount(1000),
});

async function saved(app: GoalApp): Promise<number> {
  const fromSql = await app.savedInSql(goalOfApp(CARS));
  expect(goalSaved(goalOfApp(CARS), await app.entries())).toBe(fromSql);
  return Number(fromSql);
}

describe('a saved "add" with its Goal on the outgoing half only', () => {
  it('is written without it, and comes into an empty device counting nothing still', async () => {
    const before = await openGoalApp(put(OLD));
    const { csv } = await before.exportAll();
    expect(before.cell(csv, 'old-out', 'goal_id')).toBe('');
    const after = await openGoalApp();
    const plan = after.planOf(csv);
    await after.save(plan);
    expect(await saved(after)).toBe(await saved(before));
    expect((await after.entry('old-out')).goalTakesOut).toBe(false);
    expect(plan.notes.join()).not.toContain('take money out');
    expect((await before.entry('old-out')).goalId).toBe(CARS);
  });

  it('is written without it too when a row without a Goal joined the saved half', async () => {
    const source = await openGoalApp(put(OLD));
    const { csv: file } = await source.exportAll();
    const app = await openGoalApp(put([OUT]));
    await app.knows(1);
    await app.save(app.planOf(file));
    await app.knows(2);
    const { csv } = await app.exportAll();
    expect(app.cell(csv, 'old-out', 'goal_id')).toBe('');
  });

  it('is read as a take-out from a file of an app not updated, and each one is counted', async () => {
    const app = await openGoalApp();
    const row = (group: string, account: string, sign: string, goal = '') =>
      `${group}-${account},${account},${sign}10.00,CAD,2026-01-02,transfer,${
        sign === '-' ? 'outflow' : 'inflow'
      },posted,${group},${goal}`;
    const plan = app.plan(
      row('a', 'Chequing', '-', CARS),
      row('a', 'Savings', ''),
      row('b', 'Chequing', '-', CARS),
      row('b', 'Savings', ''),
    );
    expect(plan.notes).toContain('Transfers that take money out of a goal: 2');
  });

  it('keeps it in a filtered file with the outgoing row alone', () => {
    const row = { entry: OUT, account: null, category: null, subcategory: null, book: null };
    const [header = '', line = ''] = encodeEntriesCsv([row]).split(/\r?\n/);
    expect(line.split(',')[header.split(',').indexOf('goal_id')]).toBe(CARS);
  });

  it('leaves a real take-out in the same file a take-out', async () => {
    const before = await openGoalApp(put([...OLD, ...BACK]));
    const { csv } = await before.exportAll();
    const after = await openGoalApp();
    await after.save(after.planOf(csv));
    expect((await after.entry('back-in')).goalTakesOut).toBe(true);
    expect(await saved(after)).toBe(-1000);
    expect(await saved(before)).toBe(-1000);
  });
});
