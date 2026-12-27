import type { CivilDate, EntryId, UtcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useSaveLoan } from '../hooks/use-save-loan';
import { getEntry } from '../repositories/entries-repository';
import { getLoan } from '../repositories/loans-repository';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { blockOf, forceTax, START } from './financed-tax-setup';
import { LOAN } from './loan-action-setup';
import { storedStart } from './store-financed-save-setup';
import { COSTS, ledgerTotals, STUDIO } from './tax-gap-setup';
import { lent, type LoanApp, openLoanApp } from './undo-loan-setup';

const MORE_ON = '2026-03-01' as CivilDate;

/** A "Borrow more" row of 200.00 on MORE_ON, made after the start row. */
const MORE = lent('more', 20000, {
  accountId: null,
  bookId: STUDIO,
  direction: 'inflow',
  occurredOn: MORE_ON,
  createdAt: 9000 as UtcMillis,
});

/** The app with a financed Loan of 1,000.00 on START, 150.00 of it tax, and `rows`. */
async function openFinanced(rows = [MORE]): Promise<LoanApp> {
  const app = await openLoanApp(rows, {
    direction: 'borrowed',
    bookId: STUDIO,
    countedCategoryId: COSTS,
  });
  await app.storage.transaction([
    ...bookSeed([testBook({ id: STUDIO, name: 'Studio' })]),
    ...categorySeed([testCategory({ id: COSTS, name: 'Costs', kind: 'expense' })]),
    {
      sql: `UPDATE entries SET account_id = NULL, book_id = ?, direction = 'inflow', occurred_on = ?
        WHERE id = 'start'`,
      params: [STUDIO, START],
    },
    forceTax('start', 15000),
  ]);
  return app;
}

/** Tax paid on the return and the cost before tax; null where no figure is shown. */
async function figures(app: LoanApp) {
  const block = await blockOf(app.storage);
  const { preTax } = await ledgerTotals(app.storage);
  return [block?.figures.taxPaid ?? null, preTax?.expense ?? null];
}

const COUNTED = [15000, -15000];
const NOTHING = [null, null];

async function startRow(app: LoanApp) {
  const entry = await getEntry(app.storage, 'start' as EntryId);
  if (entry === null) throw new Error('no start row');
  return entry;
}

/** The delete of the start row that the Entry editor runs; resolves to its group. */
async function deleteStart(app: LoanApp): Promise<string> {
  const entry = await startRow(app);
  return act(() => app.hooks.current.deleteEntry.mutateAsync({ entry, categoryName: null }));
}

describe('the start row in Recently Deleted (#710)', () => {
  it('takes its tax along in a single delete, and Undo brings it back', async () => {
    const app = await openFinanced();
    expect(await figures(app)).toEqual(COUNTED);

    const group = await deleteStart(app);
    expect(await app.entries()).toEqual(['more']);
    expect(await figures(app)).toEqual(NOTHING);

    await act(() => app.hooks.current.undo.mutateAsync(group));
    expect(await startRow(app)).toMatchObject({ taxAmount: 15000, taxLabel: 'HST' });
    expect(await figures(app)).toEqual(COUNTED);
  });

  it('brings its tax back with Restore', async () => {
    const app = await openFinanced([]);
    await deleteStart(app);
    expect(await figures(app)).toEqual(NOTHING);
    await app.restoreOne('start');
    expect(await startRow(app)).toMatchObject({ taxAmount: 15000, taxLabel: 'HST' });
    expect(await figures(app)).toEqual(COUNTED);
  });

  it('brings its tax back with Undo without a later row', async () => {
    const app = await openFinanced([]);
    const group = await deleteStart(app);
    expect(await figures(app)).toEqual(NOTHING);
    await act(() => app.hooks.current.undo.mutateAsync(group));
    expect(await figures(app)).toEqual(COUNTED);
  });

  it('is restored beside a later "Borrow more" row, and its tax counts again', async () => {
    const app = await openFinanced();
    await deleteStart(app);
    expect(await figures(app)).toEqual(NOTHING);
    expect(await app.restoreOne('start')).toEqual({ kind: 'restored' });
    expect(await app.entries()).toEqual(['more', 'start']);
    expect(await figures(app)).toEqual(COUNTED);
  });

  it('stays the first one, with its tax, beside a "Borrow more" row of the same day', async () => {
    const app = await openFinanced([{ ...MORE, occurredOn: START }]);
    const before = await startRow(app);
    const group = await deleteStart(app);
    expect(await figures(app)).toEqual(NOTHING);
    await act(() => app.hooks.current.undo.mutateAsync(group));
    expect((await startRow(app)).createdAt).toBe(before.createdAt);
    expect(await storedStart(app.storage, LOAN)).toMatchObject({ tax_amount: 15000 });
    expect(await figures(app)).toEqual(COUNTED);
  });

  it('counts nothing for a "Borrow more" row that the app adds after the delete', async () => {
    const app = await openFinanced();
    await deleteStart(app);
    await act(() =>
      app.hooks.current.lendMore.mutateAsync({
        loanId: LOAN,
        seen: null,
        amount: 5000,
        date: '2026-04-01' as CivilDate,
        accountId: null,
      }),
    );
    expect(await app.entries()).toHaveLength(2);
    expect(await figures(app)).toEqual(NOTHING);
  });
});

/** The delete of the whole Loan that the Loan page runs; resolves to its bin item id. */
async function deleteWholeLoan(app: LoanApp): Promise<string> {
  const result = await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
  if (result.kind !== 'deleted') throw new Error(result.kind);
  return result.itemId;
}

describe('a Loan with tax in Recently Deleted (#710)', () => {
  it.each([
    [
      'Undo',
      (app: LoanApp, itemId: string) =>
        act(() => app.hooks.current.undoDeleteLoan.mutateAsync({ itemId })),
    ],
    ['Restore', (app: LoanApp) => app.restoreOne(LOAN)],
  ])('brings the tax back once with %s', async (_, bringBack) => {
    const app = await openFinanced([]);
    const itemId = await deleteWholeLoan(app);
    expect(await app.entries()).toEqual([]);
    expect(await figures(app)).toEqual(NOTHING);

    await bringBack(app, itemId);
    expect(await app.entries()).toEqual(['start']);
    expect(await startRow(app)).toMatchObject({ taxAmount: 15000, taxLabel: 'HST' });
    expect(await figures(app)).toEqual(COUNTED);
  });
});

describe('the Start date moved beside a "Borrow more" row (#710)', () => {
  it.each([
    ['before it', '2026-02-01'],
    ['onto its day', MORE_ON],
  ])('keeps the tax %s', async (_, on) => {
    const app = await openFinanced();
    const loan = await getLoan(app.storage, LOAN);
    if (loan === null) throw new Error('no loan');
    const save = renderHook(() => useSaveLoan(), { wrapper: app.wrapper });
    const result = await act(() =>
      save.result.current.mutateAsync({ loan: loan.loan, startOn: on as CivilDate }),
    );
    expect([result, (await startRow(app)).occurredOn, await figures(app)]).toEqual([
      { kind: 'saved' },
      on,
      COUNTED,
    ]);
  });
});
