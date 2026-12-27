// @vitest-environment jsdom
/** #704: a Transfer that takes out of its Goal goes into a CSV file and comes back as the same. */
import {
  type AccountId,
  type CurrencyCode,
  type Entry,
  type GoalId,
  goalSaved,
  type MinorUnits,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { testTransfer } from '../testing/entry-fixture';
import { CARS, goalOfApp, KWD_GOAL, openGoalApp, put, type GoalApp } from './goal-csv-setup';
import { CHEQUING, SAVINGS } from './csv-import-setup';

const amount = (n: number) => n as MinorUnits;
const KWD = 'KWD' as CurrencyCode;

const ADD = testTransfer('add', CHEQUING, SAVINGS, { goalId: CARS, amount: amount(500000) });
const BACK = testTransfer('back', SAVINGS, CHEQUING, {
  goalId: CARS,
  goalTakesOut: true,
  amount: amount(50000),
});

/** Every saved Entry's Goal and answer, by id. */
const links = async (app: GoalApp) =>
  Object.fromEntries((await app.entries()).map((e) => [e.id, [e.goalId, e.goalTakesOut] as const]));

/** Saved in TypeScript and SQL, checked to be the same. */
async function saved(app: GoalApp, goal = CARS): Promise<number> {
  const fromSql = await app.savedInSql(goalOfApp(goal));
  expect(goalSaved(goalOfApp(goal), await app.entries())).toBe(fromSql);
  return Number(fromSql);
}

async function bringIn(csv: string): Promise<GoalApp> {
  const app = await openGoalApp();
  await app.save(app.planOf(csv));
  return app;
}

const roundTrip = async (entries: readonly Entry[]) => {
  const app = await openGoalApp(put(entries));
  const { csv } = await app.exportAll();
  return { before: app, after: await bringIn(csv), csv };
};

describe('a whole file', () => {
  const others = [
    ...testTransfer('plain', CHEQUING, SAVINGS, { amount: amount(700) }),
    ...testTransfer('yen', 'jpy1' as AccountId, 'jpy2' as AccountId, {
      goalId: 'jg',
      amount: amount(900),
      currency: 'JPY' as CurrencyCode,
    }),
    ...testTransfer('yen-back', 'jpy2' as AccountId, 'jpy1' as AccountId, {
      goalId: 'jg',
      goalTakesOut: true,
      amount: amount(400),
      currency: 'JPY' as CurrencyCode,
    }),
    ...testTransfer('dinar', 'kwd1' as AccountId, 'kwd2' as AccountId, {
      goalId: KWD_GOAL,
      amount: amount(9999),
      currency: KWD,
    }),
    ...testTransfer('dinar-back', 'kwd2' as AccountId, 'kwd1' as AccountId, {
      goalId: KWD_GOAL,
      goalTakesOut: true,
      amount: amount(1234),
      currency: KWD,
    }),
  ];
  const standard = (id: string, direction: 'inflow' | 'outflow', n: number): Entry => ({
    ...ADD[0],
    id: id as Entry['id'],
    kind: 'standard',
    transferGroup: null,
    direction,
    amount: amount(n),
  });

  it('leaves Saved and every link as they were', async () => {
    const { before, after } = await roundTrip([
      ...ADD,
      ...BACK,
      ...others,
      standard('put', 'inflow', 300),
      standard('spent', 'outflow', 100),
    ]);
    for (const [goal, total] of [
      [CARS, 450200],
      ['jg' as GoalId, 500],
      [KWD_GOAL, 8765],
    ] as const) {
      expect(await saved(before, goal)).toBe(total);
      expect(await saved(after, goal)).toBe(total);
    }
    expect(await links(after)).toEqual(await links(before));
  });

  it('writes a take-out on its outgoing row only, and says how many it brings', async () => {
    const app = await openGoalApp(put([...ADD, ...BACK]));
    const { csv } = await app.exportAll();
    const goalOf = (id: string) => app.cell(csv, id, 'goal_id');
    expect([goalOf('back-out'), goalOf('back-in'), goalOf('add-out'), goalOf('add-in')]).toEqual([
      CARS,
      '',
      CARS,
      CARS,
    ]);
    const plan = (await openGoalApp()).planOf(csv);
    expect(plan.notes).toContain('Transfers that take money out of a goal: 1');
  });

  it('keeps the answer of a repeating and a Scheduled take-out', async () => {
    const waiting = testTransfer('wait', SAVINGS, CHEQUING, {
      goalId: CARS,
      goalTakesOut: true,
      status: 'scheduled',
      scheduleKind: 'repeating',
      dueOn: '2026-09-23' as Entry['dueOn'],
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesId: 'series',
      seriesOn: '2026-09-23' as Entry['seriesOn'],
      seriesDay: 23,
    });
    const { after } = await roundTrip(waiting);
    expect(await links(after)).toEqual({ 'wait-out': [CARS, true], 'wait-in': [CARS, true] });
    expect((await after.entries()).map((e) => e.status)).toEqual(['scheduled', 'scheduled']);
  });

  it('reads the two rows apart and in the other order', async () => {
    const app = await openGoalApp(put([...BACK, ...testTransfer('plain', CHEQUING, SAVINGS)]));
    const { csv } = await app.exportAll();
    const [header, ...rows] = csv.trim().split(/\r?\n/);
    const line = (id: string) => rows.find((r) => r.startsWith(`${id},`)) ?? '';
    const moved = [header, line('back-in'), line('plain-out'), line('back-out'), line('plain-in')];
    const after = await bringIn(moved.join('\n'));
    expect(await links(after)).toMatchObject({
      'back-out': [CARS, true],
      'back-in': [CARS, true],
    });
  });
});
