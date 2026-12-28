/** The SQL of a changed Installment gives the Category and Subcategory of the domain rule (#744). */
import { type CategoryId, changedPaymentCategory, type MinorUnits, utcMillis } from '@/domain';
import { expect, it } from 'vitest';

import { readWaitingEntries } from '../repositories/loan-action-core';
import { installmentChangeStatements } from '../repositories/loan-statements';
import { testLoan } from '../testing/loan-fixture';
import { BANK, INSTALLMENTS, LOAN, openLoan } from './loan-action-setup';

const loan = testLoan({ ...INSTALLMENTS, interestCategoryId: BANK });
const money = (value: number | null) => value as MinorUnits | null;

// "old" is the counted Category of the Loan, "bank" its interest Category.
it.each([
  ['none to none', null, null, 'other', 'other', 'sub'],
  ['a stored zero to none', 0, null, 'other', 'other', 'sub'],
  ['none to some', null, 500, 'other', 'bank', null],
  ['a stored zero to some', 0, 500, 'other', 'bank', null],
  ['none to some, same Category', null, 500, 'bank', 'bank', 'sub'],
  ['some to none', 500, null, 'other', 'old', null],
  ['some to none, same Category', 500, null, 'old', 'old', 'sub'],
  ['some to some', 500, 400, 'other', 'bank', null],
  ['some to some, same Category', 500, 400, 'bank', 'bank', 'sub'],
])('%s', async (_, before, after, stored, categoryId, subcategoryId) => {
  const client = await openLoan();
  const [first] = await readWaitingEntries(client, LOAN);
  if (first === undefined) throw new Error('No Installment waits');
  await client.transaction([
    {
      sql: `UPDATE entries SET category_id = ?, subcategory_id = 'sub', loan_interest_amount = ?
        WHERE id = ?`,
      params: [stored, before, first.id],
    },
  ]);
  const change = { id: first.id, amount: 20000 as MinorUnits, interest: money(after) };
  await client.transaction(installmentChangeStatements(loan, [change], 'p', utcMillis(9)));
  const row = (await readWaitingEntries(client, LOAN)).find(({ id }) => id === first.id);
  expect(row).toMatchObject({
    amount: 20000,
    loanInterestAmount: after,
    categoryId,
    subcategoryId,
  });
  const was = {
    categoryId: stored as CategoryId,
    subcategoryId: 'sub' as CategoryId,
    loanInterestAmount: money(before),
  };
  expect(changedPaymentCategory(loan, was, after)).toEqual({ categoryId, subcategoryId });
  await client.close();
});
