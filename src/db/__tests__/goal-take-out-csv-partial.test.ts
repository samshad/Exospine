// @vitest-environment jsdom
/** #704: a CSV file with half a take-out, or a row that joins a half already saved. */
import { goalSaved, type MinorUnits } from '@/domain';
import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { testTransfer } from '../testing/entry-fixture';
import { CHEQUING, choose, SAVINGS, TRAVEL } from './csv-import-setup';
import { CARS, type GoalApp, goalOfApp, openGoalApp, put } from './goal-csv-setup';

const ADD = testTransfer('add', CHEQUING, SAVINGS, {
  goalId: CARS,
  amount: 500000 as MinorUnits,
});
const BACK = testTransfer('back', SAVINGS, CHEQUING, {
  goalId: CARS,
  goalTakesOut: true,
  amount: 50000 as MinorUnits,
});
const TAKE = 'Transfers that take money out of a goal:';
const LOST = /Dropped unsupported links.*goal_id/;

/** A file of the app's export, cut down to the rows named. */
async function fileOf(entries = [...ADD, ...BACK], edit: (row: string) => string = (r) => r) {
  const source = await openGoalApp(put(entries));
  const { csv } = await source.exportAll();
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  return (...ids: string[]) =>
    [header, ...ids.map((id) => edit(rows.find((r) => r.startsWith(`${id},`)) ?? ''))].join('\n');
}

async function saved(app: GoalApp): Promise<number> {
  const fromSql = await app.savedInSql(goalOfApp(CARS));
  expect(goalSaved(goalOfApp(CARS), await app.entries())).toBe(fromSql);
  return Number(fromSql);
}

/** Saves a file and waits until the screen knows `count` Entries. */
async function bring(app: GoalApp, csv: string, count: number) {
  const plan = app.planOf(csv);
  await app.save(plan);
  await app.knows(count);
  return plan;
}

const link = async (app: GoalApp, id: string) => {
  const entry = await app.entry(id);
  return [entry.goalId, entry.goalTakesOut];
};

describe('a file with one half', () => {
  it('leaves Saved as it was for a filtered "add", its outgoing row only', async () => {
    const file = await fileOf();
    const app = await openGoalApp(put(BACK));
    const before = await saved(app);
    await app.knows(2);
    const plan = await bring(app, file('add-out'), 3);
    expect(await link(app, 'add-out')).toEqual([CARS, false]);
    expect(await saved(app)).toBe(before);
    expect(plan.notes.join()).not.toContain(TAKE);
  });

  it('brings a take-out in two files, outgoing first, and never adds', async () => {
    const file = await fileOf(BACK);
    const app = await openGoalApp(put(ADD));
    await app.knows(2);
    await bring(app, file('back-out'), 3);
    expect(await saved(app)).toBe(500000);
    const second = await bring(app, file('back-in'), 4);
    expect(await saved(app)).toBe(500000);
    expect(second.notes.join()).toMatch(LOST);
    expect(await link(app, 'back-in')).toEqual([null, false]);
  });

  it('brings a take-out in two files, incoming first, and never adds', async () => {
    const file = await fileOf(BACK);
    const app = await openGoalApp(put(ADD));
    await app.knows(2);
    await bring(app, file('back-in'), 3);
    const second = await bring(app, file('back-out'), 4);
    expect(await saved(app)).toBe(500000);
    expect(second.notes.join()).toMatch(LOST);
    expect(await link(app, 'back-out')).toEqual([null, false]);
  });
});

describe('two rows that do not make one Transfer', () => {
  const back = (from: string, to: string) => (row: string) =>
    row.startsWith('back-in') ? row.replace(from, to) : row;
  it.each([
    { why: 'the incoming one cannot be read', edit: back(',CAD,', ',C?D,'), into: CHEQUING },
    { why: 'its Account has another currency', edit: back('', ''), into: TRAVEL },
    { why: 'both go out', edit: back(',inflow,', ',outflow,'), into: CHEQUING },
    { why: 'both are on one Account', edit: back('', ''), into: SAVINGS },
  ])('take nothing out when $why', async ({ edit, into }) => {
    const file = await fileOf(BACK, edit);
    const app = await openGoalApp(put(ADD));
    await app.knows(2);
    const plan = choose(app.planOf(file('back-out', 'back-in')), 'Savings', SAVINGS);
    const chosen = into === CHEQUING ? plan : choose(plan, 'Chequing', into);
    expect(chosen.notes.join()).not.toContain(TAKE);
    await app.save(chosen);
    expect(await link(app, 'back-out')).toEqual([CARS, false]);
    expect(await saved(app)).toBe(500000);
  });
});

describe('a row that joins a saved half', () => {
  const only = (half: 0 | 1) => put([...ADD, BACK[half]]);

  it('takes the Goal and answer of a saved outgoing take-out, which is not changed', async () => {
    const file = await fileOf(BACK);
    const app = await openGoalApp(only(0));
    await app.knows(3);
    const before = await app.entry('back-out');
    expect(await saved(app)).toBe(450000);
    const plan = await bring(app, file('back-out', 'back-in'), 4);
    expect(await link(app, 'back-in')).toEqual([CARS, true]);
    expect(await app.entry('back-out')).toEqual(before);
    expect(await saved(app)).toBe(450000);
    expect(plan.notes).toContain(`${TAKE} 1`);
  });

  it('takes the answer of a saved incoming take-out', async () => {
    const file = await fileOf(BACK);
    const app = await openGoalApp(only(1));
    await app.knows(3);
    expect(await saved(app)).toBe(500000);
    await bring(app, file('back-out'), 4);
    expect(await link(app, 'back-out')).toEqual([CARS, true]);
    expect(await saved(app)).toBe(450000);
  });

  it('gives no half a Goal that the row does not agree on', async () => {
    const file = await fileOf(BACK, (row) => row.replace(`,${CARS},`, ',g2,'));
    const app = await openGoalApp(only(1));
    await app.knows(3);
    const plan = await bring(app, file('back-out'), 4);
    expect(await link(app, 'back-out')).toEqual([null, true]);
    expect(plan.notes.join()).toMatch(LOST);
    expect(await saved(app)).toBe(500000);
  });

  it('gives an incoming row that names a missing Goal none', async () => {
    const both = BACK.map((half) => ({ ...half, goalTakesOut: false }));
    const file = await fileOf(both, (row) => row.replace(`,${CARS},`, ',gone,'));
    const app = await openGoalApp(only(0));
    await app.knows(3);
    const plan = await bring(app, file('back-in'), 4);
    expect(await link(app, 'back-in')).toEqual([null, true]);
    expect(plan.notes.join()).toMatch(LOST);
    expect(await saved(app)).toBe(450000);
  });

  it('gives an outgoing row without a Goal none, whatever the saved half has', async () => {
    const file = await fileOf(BACK, (row) => row.replace(`,${CARS},`, ',,'));
    const app = await openGoalApp(only(1));
    await app.knows(3);
    await bring(app, file('back-out'), 4);
    expect(await link(app, 'back-out')).toEqual([null, true]);
  });

  it('says no take-out for a saved one whose Goal was removed', async () => {
    const file = await fileOf(BACK, (row) => row.replace(`,${CARS},`, ',,'));
    const app = await openGoalApp(put([{ ...BACK[0], goalId: null }]));
    await app.knows(1);
    const plan = await bring(app, file('back-in'), 2);
    expect(await link(app, 'back-in')).toEqual([null, true]);
    expect(plan.notes.join()).not.toContain(TAKE);
  });
});

describe('the Goal in the file', () => {
  it.each(['gone', 'kg'])('drops a take-out naming %s, as for an add', async (other) => {
    const file = await fileOf(BACK, (row) => row.replace(`,${CARS},`, `,${other},`));
    const app = await openGoalApp(put(ADD));
    await app.knows(2);
    const plan = await bring(app, file('back-out', 'back-in'), 4);
    expect(await link(app, 'back-out')).toEqual([null, false]);
    expect(await link(app, 'back-in')).toEqual([null, false]);
    expect(plan.notes.join()).toMatch(LOST);
    expect(plan.notes.join()).not.toContain(TAKE);
  });

  it('drops both when the two rows name different Goals', async () => {
    const file = await fileOf(ADD, (row) =>
      row.startsWith('add-in') ? row.replace(`,${CARS},`, ',g2,') : row,
    );
    const app = await openGoalApp();
    const plan = await bring(app, file('add-out', 'add-in'), 2);
    expect(await link(app, 'add-out')).toEqual([null, false]);
    expect(await link(app, 'add-in')).toEqual([null, false]);
    expect(plan.notes.join()).toMatch(LOST);
  });

  it('keeps an archived Goal', async () => {
    const file = await fileOf(BACK);
    const app = await openGoalApp([
      { sql: 'UPDATE goals SET is_archived = 1 WHERE id = ?', params: [CARS] },
    ]);
    await bring(app, file('back-out', 'back-in'), 2);
    expect(await link(app, 'back-in')).toEqual([CARS, true]);
  });

  it('changes nothing and says nothing the second time', async () => {
    const file = await fileOf();
    const app = await openGoalApp();
    const rows = file('add-out', 'add-in', 'back-out', 'back-in');
    await bring(app, rows, 4);
    const before = await app.entries();
    const again = app.planOf(rows);
    expect(again.counts.entriesToSave).toBe(0);
    expect(again.notes.join()).not.toContain(TAKE);
    await app.save(again);
    await waitFor(async () => {
      expect(await app.entries()).toEqual(before);
    });
    expect(await saved(app)).toBe(450000);
  });
});
