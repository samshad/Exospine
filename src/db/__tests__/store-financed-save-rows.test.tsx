import {
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  type MinorUnits,
  utcMillis,
  validateLoanRow,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { principalEntry } from '../repositories/loan-statements';
import { binAccount } from '../testing/bin-fixture';
import { testBook, testCategory } from '../testing/catalog-fixtures';
import { COSTS } from './tax-gap-setup';
import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import {
  byHand,
  financedLoan,
  fromRate,
  openSaveApp,
  START,
  STUDIO,
} from './store-financed-save-setup';

const INSTALLMENTS = financedLoan({
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: '2026-02-10' as CivilDate,
  monthlyPayment: 28750 as MinorUnits,
});

const taxless = async (app: Awaited<ReturnType<typeof openSaveApp>>, not: string) =>
  app.client.query<{ kind: string; tax_amount: number | null }>(
    'SELECT kind, tax_amount FROM entries WHERE id <> ? ORDER BY id',
    [not],
  );

describe('rows of a store-financed Loan other than its start (#710)', () => {
  it('gives the waiting payments of a new Loan no tax', async () => {
    const app = await openSaveApp();
    await app.create(INSTALLMENTS, byHand());
    const [start] = await app.client.query<{ id: string }>(
      "SELECT id FROM entries WHERE kind = 'loan-principal'",
    );
    const rest = await taxless(app, start?.id ?? '');
    expect(rest).toHaveLength(4);
    expect(rest.every((row) => row.kind === 'loan-payment' && row.tax_amount === null)).toBe(true);
  });

  it('gives a new payment plan no tax when an edit changes the Principal and the tax', async () => {
    const app = await openSaveApp();
    await app.create(INSTALLMENTS, byHand());
    const result = await app.save(
      { ...INSTALLMENTS, principal: 230000 as MinorUnits },
      byHand(30000),
    );
    expect(result).toEqual({ kind: 'saved' });
    const rows = await app.client.query<{ kind: string; tax_amount: number | null }>(
      'SELECT kind, tax_amount FROM entries',
    );
    expect(rows.filter((row) => row.tax_amount !== null)).toEqual([
      { kind: 'loan-principal', tax_amount: 30000 },
    ]);
  });

  it('leaves a "Borrow more" row and a payment without tax through every save', async () => {
    const app = await openSaveApp();
    await app.create(financedLoan(), fromRate());
    const later = { bookId: STUDIO, occurredOn: '2026-03-01' as CivilDate };
    await app.write(
      entrySeed([
        loanRow('more', financedLoan().id, 'loan-principal', 20000, {
          ...later,
          direction: 'inflow',
          createdAt: utcMillis(9000),
        }),
        loanRow('pay', financedLoan().id, 'loan-payment', 11500, {
          ...later,
          categoryId: financedLoan().countedCategoryId,
        }),
      ]),
    );
    const named = () =>
      app.client.query(
        "SELECT id, tax_amount, tax_rate, tax_label FROM entries WHERE id IN ('more', 'pay')",
      );
    const before = await named();

    await app.save(financedLoan({ principal: 230000 as MinorUnits }), byHand(30000));
    await app.save(financedLoan({ principal: 230000 as MinorUnits }), fromRate(10000));
    await app.save(financedLoan({ name: 'Till', principal: 230000 as MinorUnits }));

    expect(await named()).toEqual(before);
    expect(await app.start()).toMatchObject({ tax_amount: 10000 });
  });
});

describe('validateLoanRow and the tax of the start row (#710)', () => {
  const books = [testBook({ id: STUDIO })];
  const loan = financedLoan();
  const taxed = (row: Entry): Entry => ({ ...row, taxAmount: 100 as MinorUnits });
  const principal = taxed(principalEntry(loan, 'p' as EntryId, START, utcMillis(1)));
  const payment = taxed(
    loanRow('p', loan.id, 'loan-payment', 11500, {
      bookId: STUDIO,
      categoryId: loan.countedCategoryId,
    }),
  );
  const start = { rowId: 'p' as EntryId, loan };
  const ctx = {
    accounts: [binAccount(DEFAULT_ACCOUNT_ID)],
    categories: [testCategory({ id: COSTS, name: 'Costs', kind: 'expense' })],
    books,
    stored: null,
    loanStartMode: 'none' as const,
  };
  const taxOf = (row: Entry, more: object) => {
    const saved = validateLoanRow(row, { ...ctx, ...more });
    return saved.ok ? saved.value.taxAmount : saved.error;
  };

  it('keeps it only for the start row named', () => {
    expect(taxOf(principal, { start })).toBe(100);
    expect(taxOf(principal, {})).toBeNull();
    expect(taxOf(principal, { start: { ...start, rowId: 'other' } })).toBeNull();
    expect(
      taxOf(principal, { start: { ...start, loan: { ...loan, direction: 'lent' } } }),
    ).toBeNull();
    expect(taxOf({ ...principal, bookId: 'home' as never }, { start })).toBeNull();
  });

  it('never keeps it on a payment', () => {
    expect(taxOf(payment, { start })).toBeNull();
  });
});
