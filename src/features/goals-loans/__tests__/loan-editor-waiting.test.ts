/** What the editor shows for the Installments that wait (#690). */
import type { CivilDate, EntryId, Loan, MinorUnits, WaitingInstallment } from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildLoan, loanFormErrors } from '../model/loan-editor';
import type { LoanForm } from '../model/loan-form';
import { monthlyPlan, openedLoan } from './loan-editor-fixtures';

const rows = (...amounts: number[]): WaitingInstallment[] =>
  amounts.map((amount, i) => ({
    id: `w${String(i)}` as EntryId,
    dueOn: `2027-0${String(i + 2)}-26` as CivilDate,
    amount: amount as MinorUnits,
    interest: null,
  }));

function built(
  over: Partial<Loan>,
  paid: number,
  waiting: WaitingInstallment[],
  typed: Partial<LoanForm> = {},
) {
  const { form, ctx } = openedLoan(over, { paid });
  return buildLoan({ ...form, ...typed }, { ...ctx, waiting });
}

const plan = (principal: number, count: number): Partial<Loan> => ({
  ...monthlyPlan(count, '2027-01-26'),
  principal: principal as MinorUnits,
});
const A = plan(70000, 4);
const B = plan(60000, 3);
const C = plan(40000, 4);

describe('name only', () => {
  it('A, none waits: no preview, an empty payment, no error', () => {
    const got = built(A, 40000, [], { name: 'x' });
    expect([got.preview, got.form.paymentText, got.loan?.monthlyPayment]).toEqual([null, '', null]);
    const all = new Set(['amount', 'name'] as const);
    expect(loanFormErrors(got.problems, all, got.form, got.floorText)).toEqual({});
    expect(got.problems).toEqual([]);
  });

  it('B: the uneven rows that wait, and the first amount', () => {
    const got = built(B, 30000, rows(20000, 10000), { name: 'x' });
    expect(got.preview).toBe(
      '2 installments of $200.00 USD (last $100.00 USD), Feb 26, 2027 to Mar 26, 2027',
    );
    expect([got.form.paymentText, got.loan?.monthlyPayment]).toEqual(['200.00', 20000]);
  });

  it('C: the three that wait', () => {
    const got = built(C, 10000, rows(10000, 10000, 10000), { name: 'x' });
    expect(got.preview).toBe('3 installments of $100.00 USD, Feb 26, 2027 to Apr 26, 2027');
    expect([got.form.paymentText, got.loan?.monthlyPayment]).toEqual(['100.00', 10000]);
  });

  it('an archived Loan shows and stores the plan of a Restore', () => {
    const over = { ...B, isArchived: true, archivedInstallmentCount: 2 };
    const got = built(over, 30000, [], { name: 'x' });
    expect(got.preview).toMatch(/^2 installments of \$150\.00 USD/);
    expect([got.form.paymentText, got.loan?.monthlyPayment]).toEqual(['150.00', 15000]);
  });
});

describe('a plan field changed', () => {
  const waiting = rows(20000, 10000);
  const shown = (typed: Partial<LoanForm>, over = B, paid = 30000, held = waiting) => {
    const got = built(over, paid, held, typed);
    return [got.preview, got.form.paymentText];
  };
  const evenLine = '2 installments of $150.00 USD, Feb 26, 2027 to Mar 26, 2027';
  const asStored = [
    '2 installments of $200.00 USD (last $100.00 USD), Feb 26, 2027 to Mar 26, 2027',
    '200.00',
  ];

  it('the new split, in the preview and the payment', () => {
    const two = '2 installments of $150.00 USD, Feb 26, 2027 to Apr 26, 2027';
    expect(shown({ everyText: '2' })).toEqual([two, '150.00']);
    const five = '5 installments of $60.00 USD, Feb 26, 2027 to Jun 26, 2027';
    expect(shown({ termChoice: 6 })).toEqual([five, '60.00']);
  });

  it('the rows that wait when the split equals them', () => {
    const one = { ...plan(40000, 1), firstDueDate: '2027-02-26' as CivilDate };
    const got = shown({ unit: 'weekly' }, one, 0, rows(40000));
    expect(got).toEqual(['1 installment of $400.00 USD, Feb 26, 2027', '400.00']);
  });

  it.each<[string, Partial<LoanForm>]>([
    ['no count', { countText: '' }],
    ['a count that is used up', { countText: '1' }],
    ['more payments than a plan can have', { countText: '99999' }],
    ['no interval', { everyText: '' }],
    ['an interval of 0', { everyText: '0' }],
    ['no amount', { amountText: '' }],
  ])('no preview and an empty payment with %s', (_name, typed) => {
    expect(shown(typed)).toEqual([null, '']);
  });

  it('typed back, or Flexible and back, reads as stored', () => {
    expect(shown({ countText: '3', everyText: '1', planKind: 'installments' })).toEqual(asStored);
    expect(shown({ planKind: 'flexible' })[0]).toBeNull();
  });

  it('a Loan stored without an interval: the split that the save makes', () => {
    const over = { ...B, intervalCount: null, intervalUnit: null };
    expect(shown({ name: 'x' }, over)).toEqual([evenLine, '150.00']);
  });

  it('a currency without decimals', () => {
    const { form, ctx } = openedLoan({ ...B, principal: 600 as MinorUnits }, { paid: 300 });
    const info = ctx.info && { ...ctx.info, exponent: 0 };
    const got = buildLoan(
      { ...form, amountText: '600' },
      { ...ctx, info, waiting: rows(200, 100) },
    );
    expect([got.form.paymentText, got.loan?.monthlyPayment]).toEqual(['200', 200]);
  });
});

describe('words that would be untrue are left out', () => {
  it('no preview line when rows before the last differ', () => {
    const got = built(plan(45000, 3), 0, rows(20000, 15000, 10000));
    expect([got.preview, got.form.paymentText]).toEqual([null, '200.00']);
  });

  const typed = { paymentText: '90', paymentManual: true };

  it('no hint when the waiting rows are not an even split', () => {
    expect(built(B, 30000, rows(20000, 10000), typed).paymentHint).toBeNull();
  });

  it('keeps the hint when only the rounding makes the last one differ', () => {
    const got = built(plan(10000, 3), 0, rows(3333, 3333, 3334), typed);
    expect(got.paymentHint).toBe('Each installment is $33.33 USD, set by the number of payments.');
  });

  it('a typed payment stays as typed', () => {
    const got = built(B, 30000, rows(20000, 10000), typed);
    expect([got.form.paymentText, got.loan?.monthlyPayment]).toEqual(['90', 9000]);
  });
});
