// @vitest-environment node
/** The rows an edit of a Loan stores when the count is not changed (#690): date and amount. */
import { describe, expect, it } from 'vitest';

import {
  day,
  money,
  open,
  plannedSum,
  save,
  type Stored,
  storedTerms,
} from './loan-edit-stored-setup';

/** 700.00 lent, four payments of 100.00 made of a count of 4: 300.00 owed, one row waits. */
const COUNT_USED_UP: Stored = {
  principal: 70000,
  paid: [
    ['p1', 10000, '2027-01-10'],
    ['p2', 10000, '2027-02-10'],
    ['p3', 10000, '2027-03-10'],
    ['p4', 10000, '2027-04-10'],
  ],
  waiting: [['w1', 10000, '2027-05-10']],
};

/** Two extra payments came off; three rows of 100.00 still wait. 500.00 lent, 200.00 paid. */
const THREE_WAIT: Stored = {
  principal: 50000,
  paid: [
    ['p1', 10000, '2027-01-10'],
    ['p2', 10000, '2027-02-10'],
  ],
  waiting: [
    ['w1', 10000, '2027-03-10'],
    ['w2', 10000, '2027-04-10'],
    ['w3', 10000, '2027-05-10'],
  ],
};

async function expectStored(
  before: Stored,
  change: Parameters<typeof save>[1],
  want: readonly string[],
  owed: number,
) {
  const client = await open(before);
  const { preview, stored } = await save(client, change);
  expect(stored).toEqual(want);
  expect(preview).toEqual(stored);
  expect(plannedSum(stored)).toBeLessThanOrEqual(owed);
  return client;
}

describe('A: the count is used up and money is still owed', () => {
  it('A amount: plans all 400.00 after 100.00 more', async () => {
    await expectStored(COUNT_USED_UP, { principal: money(80000) }, ['2027-05-10 40000'], 40000);
  });

  it('A interval: plans all 300.00 when only the interval changed', async () => {
    await expectStored(COUNT_USED_UP, { intervalCount: 2 }, ['2027-05-10 30000'], 30000);
  });

  it('A none waits: plans one row for all 400.00 after 100.00 more', async () => {
    const before = { ...COUNT_USED_UP, waiting: [] };
    await expectStored(before, { principal: money(80000) }, ['2027-05-10 40000'], 40000);
  });
});

describe('B: more rows wait than the count less the payments made', () => {
  it('B: keeps three rows of 110.00 for 330.00', async () => {
    const want = ['2027-03-10 11000', '2027-04-10 11000', '2027-05-10 11000'];
    await expectStored(THREE_WAIT, { principal: money(53000) }, want, 33000);
  });
});

describe('C: fewer cents left than payments to make', () => {
  it('C interval: the rows of 0.02 take the yearly dates', async () => {
    const before: Stored = {
      principal: 10002,
      paid: [['p1', 10000, '2027-01-10']],
      waiting: [
        ['w1', 1, '2027-02-10'],
        ['w2', 1, '2027-03-10'],
      ],
    };
    const want = ['2027-02-10 1', '2028-02-10 1'];
    const client = await expectStored(before, { intervalUnit: 'yearly' }, want, 2);
    expect(await storedTerms(client)).toMatchObject({ interval_unit: 'yearly' });
  });

  it('C first due date: the rows of 0.02 move with it when no payment was made', async () => {
    const before: Stored = {
      principal: 2,
      waiting: [
        ['w1', 1, '2027-01-10'],
        ['w2', 1, '2027-02-10'],
      ],
    };
    const want = ['2027-06-15 1', '2027-07-15 1'];
    const client = await expectStored(before, { firstDueDate: day('2027-06-15') }, want, 2);
    expect(await storedTerms(client)).toMatchObject({ first_due_date: '2027-06-15' });
  });
});
