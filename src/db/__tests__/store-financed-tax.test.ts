// @vitest-environment node
import {
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  type LoanId,
  type MinorUnits,
  NO_TAX_FIELDS,
  type StartTax,
  utcMillis,
  validateLoanRow,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import { principalEntry } from '../repositories/loan-statements';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { loanRow, testLoan } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import {
  business,
  cashBalance,
  COSTS,
  ledgerTotals,
  openStudio,
  Q1,
  returnFigures,
  STUDIO,
} from './tax-gap-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const START = '2026-01-10' as CivilDate;
const NOW = utcMillis(5000);

/** Equipment for 1,150.00, 150.00 of it tax, bought with store financing. */
const FINANCED = testLoan({
  id: 'loan-gear' as LoanId,
  name: 'Equipment',
  direction: 'borrowed',
  principal: 115000 as MinorUnits,
  bookId: STUDIO,
  countedCategoryId: COSTS,
});

function start(loan = FINANCED, tax?: StartTax): Statement[] {
  let n = 0;
  const nextId = () => `loan-row-${String((n += 1))}` as EntryId;
  return createLoanStatements(loan, START, nextId, NOW, tax);
}

/** Ten payments of 115.00 from Cash, one a month from February; `categoryId` as the Loan gives it. */
const payments = (categoryId: Entry['categoryId']): Entry[] =>
  Array.from({ length: 10 }, (_, i) =>
    loanRow(`pay-${String(i + 1)}`, FINANCED.id, 'loan-payment', 11500, {
      bookId: STUDIO,
      categoryId,
      occurredOn: `2026-${String(i + 2).padStart(2, '0')}-10` as CivilDate,
    }),
  );

const taxedStart = (): Statement[] =>
  start(FINANCED, { ...NO_TAX_FIELDS, taxAmount: 15000 as MinorUnits, taxIsManual: true });

describe('the tax on a store-financed business purchase (#710)', () => {
  it('puts the 150.00 into tax paid of the quarter the Loan starts in', async () => {
    client = await openStudio(payments(COSTS), taxedStart());
    expect((await returnFigures(client, Q1))?.taxPaid).toBe(15000);
  });

  it('gives 1,000.00 as the cost before tax once all ten parts are paid', async () => {
    client = await openStudio(payments(COSTS), taxedStart());
    expect((await ledgerTotals(client)).preTax?.expense).toBe(100000);
  });

  it('counts the cost once and takes 1,150.00 from Cash, right today', async () => {
    client = await openStudio(payments(COSTS), start());
    expect((await ledgerTotals(client)).full?.expense).toBe(115000);
    expect(await cashBalance(client)).toBe(-115000);
  });
});

describe('what the writes of today do with that tax (#710)', () => {
  const taxed = { taxAmount: 15000 as MinorUnits };
  const row = { accounts: [], categories: [], books: [], stored: null };

  it('strips a tax given to the Principal row', () => {
    const principal = principalEntry(FINANCED, 'p' as EntryId, START, NOW);
    const saved = validateLoanRow({ ...principal, ...taxed }, { ...row, loanStartMode: 'none' });
    expect(saved.ok && saved.value.taxAmount).toBeNull();
  });

  it('reads 0 for a tax already stored on a payment', async () => {
    client = await openStudio(payments(COSTS), start());
    await client.transaction([
      { sql: `UPDATE entries SET tax_amount = 1500 WHERE id = 'pay-1'`, params: [] },
    ]);
    expect((await returnFigures(client, Q1))?.taxPaid).toBe(0);
  });

  it('counts the cost twice and takes 1,150.00 too much with a purchase beside the Loan', async () => {
    const purchase = business('purchase', START, 'expense', 115000, 15000);
    client = await openStudio([...payments(COSTS), purchase], start());
    expect((await returnFigures(client, Q1))?.taxPaid).toBe(15000);
    expect((await ledgerTotals(client)).full?.expense).toBe(230000);
    expect(await cashBalance(client)).toBe(-230000);
  });

  it('is right in every figure when the Loan went into Cash and the purchase left it', async () => {
    const purchase = business('purchase', START, 'expense', 115000, 15000);
    const intoCash = { ...FINANCED, startMode: 'account', accountId: DEFAULT_ACCOUNT_ID } as const;
    client = await openStudio([purchase], start(intoCash));
    expect(await cashBalance(client)).toBe(0);
    await client.transaction(entrySeed(payments(null)));
    expect((await returnFigures(client, Q1))?.taxPaid).toBe(15000);
    const { full, preTax } = await ledgerTotals(client);
    expect([full?.expense, preTax?.expense]).toEqual([115000, 100000]);
    expect(await cashBalance(client)).toBe(-115000);
  });
});
