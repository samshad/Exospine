// @vitest-environment node
/** A kept edit saved after the sums changed, and an edit that storage refuses part way (#690). */
import { answerLoanEdit } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { loanEditMarked, loanEditStatements } from '../repositories/loan-save-repository';
import {
  env,
  money,
  open,
  paymentRow,
  planEdit,
  plannedSum,
  readBasis,
  START,
  type Stored,
  storedTerms,
  waitingRows,
} from './loan-edit-stored-setup';

/** 1,000.00 lent and 200.00 more later, one payment of 500.00: 700.00 owed, three rows wait. */
const LENT_MORE: Stored = {
  principal: 100000,
  more: [['more', 20000, '2026-12-15']],
  paid: [['p1', 50000, '2027-01-10']],
  waiting: [
    ['w1', 23333, '2027-02-10'],
    ['w2', 23333, '2027-03-10'],
    ['w3', 23334, '2027-04-10'],
  ],
};
const OLD_ROWS = ['2027-02-10 23333', '2027-03-10 23333', '2027-04-10 23334'];

/** The amount goes down to 600.00; a payment of `amount` is saved before that write lands. */
async function keptEdit(amount: number) {
  const client = await open(LENT_MORE);
  const { statements, wish, written, first } = await planEdit(client, { principal: money(60000) });
  await client.transaction([paymentRow(['meanwhile', amount, '2026-12-20'])]);
  await client.transaction(statements);
  // The first write is held back.
  expect(await waitingRows(client)).toEqual(OLD_ROWS);
  const basis = await readBasis(client);
  const ownMarker = await loanEditMarked(client, 'new');
  const answer = answerLoanEdit({ wish, first, written, ownMarker }, basis.read, basis.lists);
  return { client, basis, answer };
}

describe('a kept edit on a Loan with more lent later', () => {
  it('kept edit saved: the floor rose to 500.00, and 100.00 over three rows is stored', async () => {
    const { client, basis, answer } = await keptEdit(20000);
    if (answer.answer !== 'plan') throw new Error(JSON.stringify(answer));
    const edit = { loan: answer.loan, startOn: START };
    await client.transaction(loanEditStatements(basis, edit, env('new')));
    const stored = await waitingRows(client);
    expect(stored).toEqual(['2027-02-10 3333', '2027-03-10 3333', '2027-04-10 3334']);
    // 600.00 + 200.00 lent, 700.00 paid.
    expect(plannedSum(stored)).toBeLessThanOrEqual(10000);
    expect(await storedTerms(client)).toMatchObject({ principal: 60000 });
  });

  it('kept edit refused: the floor rose to 700.00, and no row changes', async () => {
    const { client, answer } = await keptEdit(40000);
    expect(answer).toMatchObject({ answer: 'refused', refusal: { reason: 'invalid' } });
    expect(await waitingRows(client)).toEqual(OLD_ROWS);
    expect(await storedTerms(client)).toMatchObject({ principal: 100000 });
  });
});

/** Storage refuses the second new Installment, after the old ones were removed in the batch. */
const refuseSecondRow = (client: DbClient) =>
  client.transaction([
    {
      sql: `CREATE TRIGGER refuse_row BEFORE INSERT ON entries WHEN NEW.id = 'new-2'
        BEGIN SELECT RAISE(ABORT, 'storage refused'); END`,
    },
  ]);

describe('all or nothing', () => {
  it('all or nothing: one new row fails, so every old row and term stays', async () => {
    const client = await open(LENT_MORE);
    const before = await storedTerms(client);
    const { statements, preview } = await planEdit(client, {
      principal: money(130000),
      intervalUnit: 'yearly',
    });
    // 1,500.00 lent, 500.00 paid: three rows would replace the old three.
    expect(preview).toEqual(['2027-02-10 33333', '2028-02-10 33333', '2029-02-10 33334']);
    await refuseSecondRow(client);
    await expect(client.transaction(statements)).rejects.toThrow('storage refused');
    expect(await waitingRows(client)).toEqual(OLD_ROWS);
    expect(await storedTerms(client)).toEqual(before);
  });
});
