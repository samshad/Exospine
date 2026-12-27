// @vitest-environment node
/** A waiting Installment stored without a Due date is due on its own date on its Loan too (#700). */
import { afterEach, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { readLoanRows } from '../repositories/loan-rows-read';
import { getLoan } from '../repositories/loans-repository';
import { date, LOAN, openLoan } from './loan-action-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

it.each([
  ['the soonest', "occurred_on = '2027-01-10'"],
  ['every one', '1'],
])('the next due date counts it when %s has no Due date', async (_, which) => {
  client = await openLoan();
  await client.transaction([
    { sql: `UPDATE entries SET due_on = NULL WHERE status = 'scheduled' AND ${which}`, params: [] },
  ]);
  const { waiting } = await readLoanRows(client, LOAN);
  expect(waiting[0]?.dueOn).toBe('2027-01-10');
  expect((await getLoan(client, LOAN))?.nextDue).toBe(date('2027-01-10'));
});

it('keeps the Due date of a row that has one, over the date it is entered on', async () => {
  client = await openLoan();
  await client.transaction([
    {
      sql: `UPDATE entries SET due_on = '2027-01-07'
            WHERE status = 'scheduled' AND occurred_on = '2027-01-10'`,
      params: [],
    },
  ]);
  const { waiting } = await readLoanRows(client, LOAN);
  expect(waiting[0]?.dueOn).toBe('2027-01-07');
  expect((await getLoan(client, LOAN))?.nextDue).toBe(date('2027-01-07'));
});
