// @vitest-environment node
/** The stored rows of a plan that goes on from 28 February keep the 31st (#690, line 2). */
import type { Loan } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { payLoan, readWaitingEntries, respreadLoan } from '../repositories/loan-actions-repository';
import { date, envAt, INSTALLMENTS, LOAN, openLoan } from './loan-action-setup';
import { save, waitingRows } from './loan-edit-stored-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const TODAY = date('2027-01-31');

/** 1000.00 in four from 31 January 2027, with `paid` recorded against the January Installment. */
async function openWithJanuaryPaid(paid: number) {
  client = await openLoan({ ...INSTALLMENTS, firstDueDate: date('2027-01-31') });
  const [january] = await readWaitingEntries(client, LOAN);
  const outcome = await payLoan(
    client,
    {
      loanId: LOAN,
      seen: null,
      amount: paid,
      date: TODAY,
      today: TODAY,
      accountId: null,
      paying: january?.id ?? null,
    },
    envAt(100),
  );
  if (!outcome.ok) throw new Error(`refused: ${outcome.error}`);
  await client.transaction(outcome.value.statements);
}

describe('a saved plan from 28 February', () => {
  it('keeps the 31st in the rows a Respread stores', async () => {
    // 150.00 of 250.00: the shortfall goes to the last Installment, so a Respread has work to do.
    await openWithJanuaryPaid(15000);
    const outcome = await respreadLoan(client, { loanId: LOAN }, envAt(200, 'respread'));
    if (!outcome.ok) throw new Error(`refused: ${outcome.error}`);
    await client.transaction(outcome.value.statements);
    expect(await waitingRows(client)).toEqual([
      '2027-02-28 28333',
      '2027-03-31 28333',
      '2027-04-30 28334',
    ]);
  });

  it('keeps the 31st in the rows an edit stores, as its preview showed', async () => {
    await openWithJanuaryPaid(25000);
    const rows = ['2027-02-28 35000', '2027-03-31 35000', '2027-04-30 35000'];
    expect(await save(client, { principal: 130000 as Loan['principal'] })).toEqual({
      preview: rows,
      stored: rows,
    });
  });
});
