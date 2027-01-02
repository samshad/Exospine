/**
 * A press of two bills and an Installment with one or both bills held back, and a bill that somebody
 * else settled or deleted meanwhile (QA facts R2-1, 3 and 4). e1 is 45.00, e2 30.00, the Loan's
 * first Installment 200.00, all due 5 Dec; today is 10 Dec.
 */
import {
  buildDeleteBundle,
  type CategoryId,
  type EntryId,
  loanStepOf,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import { createEntryStatement } from '../repositories/entries-repository';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testLoan } from '../testing/loan-fixture';
import { pause, stored, withNeighbour } from './helpers/attachment-saves-s5';
import type { Saves } from './helpers/attachment-saves';
import {
  BILL,
  changed,
  inputOf,
  line,
  openPress,
  pressHeld,
  rowOf,
  TODAY,
} from './helpers/resolve-beside-press';
import { createWorld } from './helpers/sync-devices';
import { amountOf, bill, day } from './schedule-fixtures';

const world = createWorld();
afterEach(() => {
  world.end();
});

const SECOND = bill('e2', '2026-12-05', { amount: amountOf(3000), categoryId: null });

let ids = 0;
const LOAN = [
  ...categorySeed([testCategory({ id: 'counted' as CategoryId, name: 'Car costs' })]),
  ...createLoanStatements(
    testLoan({
      direction: 'borrowed',
      principal: 80000 as MinorUnits,
      planKind: 'installments',
      installmentCount: 4,
      intervalCount: 1,
      intervalUnit: 'monthly',
      firstDueDate: day('2026-12-05'),
      countedCategoryId: 'counted' as CategoryId,
    }),
    day('2026-12-01'),
    () => `r${String((ids += 1))}` as EntryId,
    utcMillis(1),
  ),
];

/** "status date amount" of the Loan's rows, by date. */
const loanRows = async (app: Saves) =>
  (
    await app.device.database.client.query<Record<string, string | number>>(
      `SELECT status, occurred_on, amount FROM entries WHERE loan_id IS NOT NULL
       ORDER BY occurred_on`,
    )
  ).map((row) => `${String(row.status)} ${String(row.occurred_on)} ${String(row.amount)}`);
const billRows = async (app: Saves) => (await stored(app)).filter((one) => !one.startsWith('r'));

const LOAN_WAITS = [
  'posted 2026-12-01 80000',
  'scheduled 2026-12-05 20000',
  'scheduled 2027-01-05 20000',
  'scheduled 2027-02-05 20000',
  'scheduled 2027-03-05 20000',
];
const LOAN_PAID = LOAN_WAITS.map((one) =>
  one === 'scheduled 2026-12-05 20000' ? `posted ${TODAY} 20000` : one,
);

/** Pay all due: both bills and the Loan's first Installment in one press. */
async function payAllDue() {
  const setup = await openPress(world, [createEntryStatement(SECOND), ...LOAN]);
  const { app } = setup;
  const [first] = await app.device.database.client.query<{ id: string }>(
    `SELECT id FROM entries WHERE loan_id IS NOT NULL AND status = 'scheduled'
     ORDER BY occurred_on`,
  );
  const step = loanStepOf(await rowOf(app, String(first?.id)), day(TODAY), null);
  if (!step) throw new Error('not an Installment');
  const input = {
    ...(await inputOf(app, 'pay', ['e1', 'e2'])),
    loans: {
      steps: [step],
      today: day(TODAY),
      scope: { kind: 'all' as const },
      dueBy: day(TODAY),
      originalDay: false,
      eligible: () => true,
    },
  };
  return { setup, app, input };
}

describe('Pay all due of two bills and an Installment', () => {
  it('one bill held back: it is counted and waits; the other and the Installment are paid', async () => {
    const { setup, app, input } = await payAllDue();

    const { answer, error } = await pressHeld(
      setup,
      input,
      (elsewhere) => elsewhere(changed('e2', 'amount = 3500')),
      ['e2'],
    );

    expect(error).toBeNull();
    expect(answer?.heldBack).toBe(1);
    expect(answer?.undo.map(({ written }) => written.map(({ id }) => id))).toEqual([['e1']]);
    expect(answer?.settled).toEqual([]);
    expect(answer?.loanUndos).toHaveLength(1);
    expect(await billRows(app)).toEqual(
      withNeighbour(
        line('e1', 'posted', 4500, TODAY),
        line('e1_n1', 'scheduled', 4500, '2027-01-05'),
        line('e2', 'scheduled', 3500, '2026-12-05'),
      ),
    );
    expect(await loanRows(app)).toEqual(LOAN_PAID);
  });

  it('both bills held back: it throws, and no Installment is paid', async () => {
    const { setup, app, input } = await payAllDue();

    const { answer, error, writes } = await pressHeld(
      setup,
      input,
      (elsewhere) => elsewhere(changed('e1', 'amount = 5000'), changed('e2', 'amount = 3500')),
      ['e1', 'e2'],
    );

    expect(error).toBeInstanceOf(Error);
    expect(answer).toBeUndefined();
    await pause();
    expect(writes()).toBe(1);
    expect(await billRows(app)).toEqual(
      withNeighbour(
        line('e1', 'scheduled', 5000, '2026-12-05'),
        line('e2', 'scheduled', 3500, '2026-12-05'),
      ),
    );
    expect(await loanRows(app)).toEqual(LOAN_WAITS);
  });

  it('nothing held back (twin): all three are paid, and the answer has no heldBack', async () => {
    const { setup, app, input } = await payAllDue();

    const { answer, error } = await pressHeld(setup, input, () => Promise.resolve(), []);

    expect(error).toBeNull();
    expect(Object.keys(answer ?? {})).not.toContain('heldBack');
    expect(answer?.undo).toHaveLength(2);
    expect(answer?.loanUndos).toHaveLength(1);
    expect(await billRows(app)).toEqual(
      withNeighbour(
        line('e1', 'posted', 4500, TODAY),
        line('e1_n1', 'scheduled', 4500, '2027-01-05'),
        line('e2', 'posted', 3000, TODAY),
        line('e2_n1', 'scheduled', 3000, '2027-01-05'),
      ),
    );
    expect(await loanRows(app)).toEqual(LOAN_PAID);
  });
});

/** The next bill that somebody else's payment or skip of e1 makes. */
const theirNext = () =>
  createEntryStatement({
    ...bill('e1_n1', '2027-01-05', { amount: amountOf(4500), categoryId: null }),
    seriesId: BILL.seriesId,
  });
const NEXT = line('e1_n1', 'scheduled', 4500, '2027-01-05');

const THEIRS = [
  {
    what: 'paid on 8 Dec',
    settled: ['posted'],
    after: [line('e1', 'posted', 4500, '2026-12-08'), NEXT],
    statements: () => [
      changed('e1', "status = 'posted', occurred_on = '2026-12-08', next_occurrence_created = 1"),
      theirNext(),
    ],
  },
  {
    what: 'skipped',
    settled: ['skipped'],
    after: [line('e1', 'skipped', 4500, '2026-12-05'), NEXT],
    statements: () => [
      changed('e1', "status = 'skipped', next_occurrence_created = 1"),
      theirNext(),
    ],
  },
  {
    what: 'deleted',
    settled: [],
    after: [],
    statements: () =>
      deleteBundleStatements(
        buildDeleteBundle(
          [{ type: 'entry', entry: BILL, categoryName: null }],
          utcMillis(Date.now()),
          'gone',
        ),
      ),
  },
];

describe.each([
  ['Mark paid', 'pay'],
  ['Skip', 'skip'],
] as const)('%s of a bill that somebody else has meanwhile', (_, action) => {
  // Skip over somebody else's skip: a skip has no day, and facts 4 and "not a fault" disagree.
  const theirCases = THEIRS.filter(({ what }) => action === 'pay' || what !== 'skipped');

  it.each(theirCases)(
    '$what: no Undo record, nothing thrown',
    async ({ what, settled, ...their }) => {
      const setup = await openPress(world);
      const { app } = setup;
      const input = await inputOf(app, action);
      const theirs = withNeighbour(...their.after);

      const { answer, error } = await pressHeld(
        setup,
        input,
        async (elsewhere) => {
          await elsewhere(...their.statements());
          expect(await stored(app)).toEqual(theirs);
        },
        what === 'deleted' ? [] : ['e1'],
      );

      expect(error).toBeNull();
      expect(answer?.undo).toEqual([]);
      expect(answer?.settled).toEqual(settled);
      expect(answer?.heldBack ?? 0).toBe(0);
      await pause();
      expect(await stored(app)).toEqual(theirs);
      expect(app.unsaved()).toBe(0);
    },
  );
});
