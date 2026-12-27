// @vitest-environment node
import {
  type CurrencyCode,
  filteredTotals,
  HOME_BOOK_ID,
  type LoanId,
  type MinorUnits,
  preTaxTotals,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import {
  blockOf,
  financedLoan,
  forceTax,
  START,
  startStatements,
  taxedOnlyGroups,
} from './financed-tax-setup';
import { business, COSTS, ledgerTotals, openStudio, STUDIO } from './tax-gap-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const GEAR = financedLoan();
const TAXED_START = forceTax('loan-gear-start', 15000);

const pay = (id: string, cents: number) =>
  loanRow(id, GEAR.id, 'loan-payment', cents, {
    bookId: STUDIO,
    categoryId: COSTS,
    occurredOn: START,
  });

describe('the Tax Report of a store-financed purchase (#710)', () => {
  it('shows the tax and a cost before tax of -150.00 with no payment yet', async () => {
    const other = business('other', '2026-02-01', 'expense', 11500, 1500);
    client = await openStudio([], [...startStatements(GEAR), TAXED_START]);
    const block = await blockOf(client, '2026-01-01', '2026-03-31');
    expect(block?.figures).toMatchObject({
      taxPaid: 15000,
      expensesPreTax: -15000,
      totalExpenses: 0,
      netTax: -15000,
    });
    expect(block?.categories).toEqual([
      expect.objectContaining({ categoryId: COSTS, taxPaid: 15000, expensesPreTax: -15000 }),
    ]);
    expect(block?.books.find((b) => b.bookId === STUDIO)).toMatchObject({
      count: 1,
      taxPaid: 15000,
    });
    expect(block?.count).toBe(1);
    expect((await taxedOnlyGroups(client)).length).toBe(1);

    await client.transaction(entrySeed([{ ...other, taxLabel: 'GST' }]));
    const two = await blockOf(client, '2026-01-01', '2026-03-31');
    expect(two?.labels).toEqual([
      expect.objectContaining({ label: 'GST', taxPaid: 1500 }),
      expect.objectContaining({ label: 'HST', taxPaid: 15000 }),
    ]);
  });

  it('adds no line to totals in full, and one to totals before tax', async () => {
    client = await openStudio([], [...startStatements(GEAR), TAXED_START]);
    const { full, preTax } = await ledgerTotals(client);
    expect(full).toBeUndefined();
    expect(preTax).toMatchObject({ income: 0, expense: -15000, net: 15000 });
    const groups = await taxedOnlyGroups(client);
    expect(filteredTotals(groups)).toEqual([]);
    expect(preTaxTotals(groups)).toHaveLength(1);
  });

  it.each([
    ['paid in full', [115000], 115000],
    ['paid with interest', [60000, 65000], 125000],
    ['paid with a store fee', [115000, 2500], 117500],
    ['paid off early', [11500, 103500], 115000],
    ['half paid', [11500, 11500, 11500, 11500, 11500], 57500],
  ])('counts the tax once when the Loan is %s', async (_, parts, cost) => {
    client = await openStudio(
      parts.map((cents, i) => pay(`pay-${String(i)}`, cents)),
      [...startStatements(GEAR), TAXED_START],
    );
    expect((await blockOf(client))?.figures.taxPaid).toBe(15000);
    const { full, preTax } = await ledgerTotals(client);
    expect([full?.expense, preTax?.expense]).toEqual([cost, cost - 15000]);
  });

  it.each([
    ['Lent', financedLoan({ direction: 'lent' })],
    ['in Home', financedLoan({ bookId: HOME_BOOK_ID })],
    ['into an Account', financedLoan({ startMode: 'account', accountId: 'account-cash' as never })],
  ])('counts nothing for the start of a Loan that is %s', async (_, loan) => {
    client = await openStudio([], [...startStatements(loan), TAXED_START]);
    expect(await blockOf(client)).toBeUndefined();
    expect(await taxedOnlyGroups(client)).toEqual([]);
  });

  it('counts nothing for a "Borrow more" row or a payment with tax', async () => {
    const more = loanRow('more', GEAR.id, 'loan-principal', 20000, {
      bookId: STUDIO,
      occurredOn: '2026-03-01' as never,
    });
    client = await openStudio(
      [more, pay('pay-1', 11500)],
      [...startStatements(GEAR), forceTax('more', 2000), forceTax('pay-1', 1500)],
    );
    expect((await blockOf(client))?.figures).toMatchObject({ taxPaid: 0, totalExpenses: 11500 });
    expect(await taxedOnlyGroups(client)).toEqual([]);
  });

  it('counts only the start when the "Borrow more" row has tax too', async () => {
    const more = loanRow('more', GEAR.id, 'loan-principal', 20000, { bookId: STUDIO });
    client = await openStudio(
      [more],
      [...startStatements(GEAR), TAXED_START, forceTax('more', 2000)],
    );
    expect((await blockOf(client))?.figures.taxPaid).toBe(15000);
  });

  it('counts nothing with the start row or the Loan in the Bin', async () => {
    const more = loanRow('more', GEAR.id, 'loan-principal', 20000, { bookId: STUDIO });
    client = await openStudio([more], [...startStatements(GEAR), TAXED_START]);
    await client.transaction([
      { sql: `DELETE FROM entries WHERE id = 'loan-gear-start'`, params: [] },
    ]);
    expect(await blockOf(client)).toBeUndefined();

    await client.transaction([
      ...startStatements(financedLoan({ id: 'loan-2' as LoanId })),
      forceTax('loan-2-start', 15000),
      { sql: `DELETE FROM loans WHERE id = 'loan-2'`, params: [] },
    ]);
    expect(await blockOf(client)).toBeUndefined();
  });

  it.each([
    ['JPY', 1150, 150],
    ['KWD', 1150000, 150000],
  ])('shows a currency that only the start is in (%s)', async (code, principal, tax) => {
    const loan = financedLoan({
      currency: code as CurrencyCode,
      principal: principal as MinorUnits,
    });
    client = await openStudio([], [...startStatements(loan), forceTax('loan-gear-start', tax)]);
    const block = await blockOf(client, '2026-01-01', '2026-12-31', code);
    expect(block?.figures).toMatchObject({ taxPaid: tax, expensesPreTax: -tax, totalExpenses: 0 });
    const { full, preTax } = await ledgerTotals(client);
    expect(full).toBeUndefined();
    expect(preTax).toMatchObject({ currency: code, expense: -tax });
  });
});
