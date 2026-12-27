import {
  type BudgetId,
  buildDeleteBundle,
  type CivilDate,
  type Entry,
  type Loan,
  utcMillis,
} from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { getLoan } from '../repositories/loans-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { testLoan } from '../testing/loan-fixture';
import { INSTALLMENTS, LOAN } from './loan-action-setup';
import { lent, type LoanApp, openLoanApp, paid } from './undo-loan-setup';

const later = { status: 'scheduled', occurredOn: '2027-01-10' as CivilDate } as const;
const BUDGET = 'bud' as BudgetId;
const remaining = async (app: LoanApp) => (await getLoan(app.storage, LOAN))?.remaining;
const deleteLoan = (app: LoanApp) =>
  act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));

/** `rows` were stored on a Loan of 1,000.00; then each was deleted alone, and the Loan after them. */
async function loanInBin(rows: readonly Entry[], loan: Partial<Loan> = {}) {
  const app = await openLoanApp(rows, loan);
  for (const row of rows) await app.removeAs(`g-${row.id}`, row);
  expect(await deleteLoan(app)).toMatchObject({ kind: 'deleted' });
  expect(await app.entries()).toEqual([]);
  return app;
}

/** "Restore both" leaves everything as it was, and says why. */
async function expectRefused(app: LoanApp, entryId: string, reason: string) {
  const before = await app.stored();
  expect(await app.restoreBoth('loan', entryId)).toEqual({
    kind: 'refused',
    check: { kind: 'loan-refused', reason },
  });
  expect(await app.stored()).toEqual(before);
}

describe('"Restore both" that the Loan cannot take: neither comes back', () => {
  it('refuses a payment above the principal, and the Loan still comes back alone', async () => {
    // 1,400.00 was paid while 500.00 more was lent.
    const app = await loanInBin([lent('more', 50000), paid('pay', 140000)]);
    await expectRefused(app, 'pay', 'above-limit');
    expect(await app.restoreOne(LOAN)).toEqual({ kind: 'restored' });
    expect(await app.entries()).toEqual(['start']);
    expect(await app.bin()).toEqual(['more', 'pay']);
  });

  it('refuses a payment when the Loan was archived', async () => {
    const app = await loanInBin([paid('pay', 25000)], { isArchived: true });
    await expectRefused(app, 'pay', 'archived');
  });

  it('refuses a waiting Installment when the Loan was settled', async () => {
    const waiting = paid('w1', 25000, later);
    const all = paid('all', 100000);
    const app = await openLoanApp([all, waiting], INSTALLMENTS);
    await app.removeAs('g-w1', waiting);
    // The app does not delete a Loan with a payment on it, so its item is written straight here.
    const loan = testLoan({ id: LOAN, ...INSTALLMENTS });
    const target = { type: 'loan' as const, loan, entries: [lent('start', 100000), all] };
    const bundle = buildDeleteBundle([target], utcMillis(Date.now()), 'g-loan');
    await app.tracker.write('recently-deleted:test', deleteBundleStatements(bundle));
    expect(await app.bin()).toEqual([LOAN, 'w1']);
    await expectRefused(app, 'w1', 'settled');
  });

  it('asks for the Budget, then the Loan, and then refuses', async () => {
    const app = await openLoanApp([]);
    await app.tracker.write('recently-deleted:test', [
      budgetStatement(testBudget({ id: BUDGET, kind: 'manual' })),
    ]);
    const pay = paid('pay', 140000, { manualBudgetId: BUDGET });
    await app.add(pay);
    await app.remove(pay);
    await act(() => app.hooks.current.deleteBudget.mutateAsync({ budgetId: BUDGET }));
    await deleteLoan(app);
    expect(await app.bin()).toEqual([BUDGET, LOAN, 'pay']);

    expect(await app.restoreBoth('budget', 'pay')).toMatchObject({
      kind: 'refused',
      check: { kind: 'loan-in-recently-deleted' },
    });
    // The first answer brought the Budget back, as before; the second one writes nothing.
    expect(await app.bin()).toEqual([LOAN, 'pay']);
    await expectRefused(app, 'pay', 'above-limit');
  });

  it('checks fresh numbers when the Loan came back and was paid meanwhile', async () => {
    const app = await loanInBin([paid('pay', 40000)]);
    await app.restoreOne(LOAN);
    await app.add(paid('other', 90000));
    await expectRefused(app, 'pay', 'above-limit');
    expect(await remaining(app)).toBe(10000);
  });
});

describe('"Restore both" that fits', () => {
  async function expectBothBack(app: LoanApp) {
    expect(await app.entries()).toEqual(['pay', 'start']);
    expect(await app.bin()).toEqual([]);
    expect(await remaining(app)).toBe(60000);
    expect(app.tracker.getState().unsavedCount).toBe(0);
  }

  it('brings both back in one write', async () => {
    const app = await loanInBin([paid('pay', 40000)]);
    const works = app.storage.transaction.bind(app.storage);
    let sent = 0;
    app.storage.transaction = (statements) => {
      sent += 1;
      return works(statements);
    };
    expect(await app.restoreBoth('loan', 'pay')).toEqual({ kind: 'restored' });
    expect(sent).toBe(1);
    await expectBothBack(app);
  });

  it('a kept Restore both is written once', async () => {
    const app = await loanInBin([paid('pay', 40000)]);
    const before = await app.stored();
    const works = app.storage.transaction.bind(app.storage);
    app.storage.transaction = () => Promise.reject(new Error('disk full'));
    await expect(app.restoreBoth('loan', 'pay')).rejects.toThrow('Not saved yet');
    expect(await app.stored()).toEqual(before);
    app.storage.transaction = works;
    await act(() => app.tracker.flush());
    await expectBothBack(app);
  });

  it('pressed again after a lost answer writes nothing twice', async () => {
    const app = await loanInBin([paid('pay', 40000)]);
    const itemId = await app.binItem('pay');
    const works = app.storage.transaction.bind(app.storage);
    let sent = 0;
    app.storage.transaction = async (statements) => {
      sent += 1;
      await works(statements);
      if (sent === 1) throw new Error('answer lost');
    };
    const press = () => act(() => app.hooks.current.bothLoan.mutateAsync(itemId));
    await expect(press()).rejects.toThrow('Not saved yet');
    expect(await press()).toEqual({ kind: 'gone' });
    await act(() => app.tracker.flush());
    expect(sent).toBe(2);
    await expectBothBack(app);
  });
});
