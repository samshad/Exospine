// @vitest-environment node
/** The trim of an Undo on both sides of a Loan, in any currency, and after the Loan was settled (#700). */
import type { CurrencyCode, LoanDirection, LoanUndo } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { forgiveLoan, respreadLoan } from '../repositories/loan-actions-repository';
import { getLoan } from '../repositories/loans-repository';
import { date, envAt, LOAN, TODAY } from './loan-action-setup';
import { openOneLeft, record, runUndo, waits, write } from './loan-undo-trim-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const APRIL = '2027-04-10';
const left = async () => (await getLoan(client, LOAN))?.remaining;

const LATER: Record<string, () => Promise<LoanUndo>> = {
  'a payment': () => record(client, 12000, 110, 'b'),
  'a payment that settles the Loan': () => record(client, 15000, 110, 'b'),
  'a forgiveness': async () =>
    write(
      client,
      await forgiveLoan(
        client,
        { loanId: LOAN, seen: null, date: TODAY, categoryId: null, left: 15000 },
        envAt(110, 'b'),
      ),
    ),
  'a Respread': async () =>
    write(
      client,
      await respreadLoan(client, { loanId: LOAN, firstOn: date(APRIL) }, envAt(110, 'b')),
    ),
};

// Amounts are in minor units: 12000 is 12,000 yen, 120.00 dollars or 12.000 dinars.
const LOANS = (['JPY', 'CAD', 'KWD'] as CurrencyCode[]).flatMap((currency) =>
  (['lent', 'borrowed'] as LoanDirection[]).map((direction) => ({ currency, direction })),
);

describe.each(LOANS)('the Undo of 10000 on a $direction Loan in $currency', (loan) => {
  it.each([
    ['a payment', 13000],
    ['a payment that settles the Loan', 10000],
    ['a forgiveness', 10000],
    ['a Respread', 25000],
  ])('after %s leaves %i waiting, all that is left', async (later, amount) => {
    client = await openOneLeft(loan);
    const first = await record(client, 10000, 100, 'a');
    await LATER[later]?.();
    await runUndo(client, first);
    expect(await waits(client)).toEqual([{ amount, due_on: APRIL }]);
    expect(await left()).toBe(amount);
  });
});
