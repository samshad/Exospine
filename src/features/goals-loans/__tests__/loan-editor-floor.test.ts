import { type CurrencyCode, type MinorUnits, planLoanEdit } from '@/domain';
import { describe, expect, it } from 'vitest';

import { buildLoan, loanFormErrors } from '../model/loan-editor';
import type { LoanForm } from '../model/loan-form';
import { monthlyPlan, openedLoan } from './loan-editor-fixtures';
import { FORMATTING } from './loan-fixtures';

/** 100.00 lent, 500.00 more, 300.00 back. */
const smallFirst = () =>
  openedLoan({ principal: 10000 as MinorUnits }, { more: 50000, paid: 30000 });
/** 1,000.00 lent, 500.00 more, 1,200.00 back: the first amount can go down to 700.00. */
const floor700 = () => openedLoan({}, { more: 50000, paid: 120000 });
/** 100.00 lent, 500.00 more, 599.98 back in one payment: 0.02 left. */
const nearlyBack = () =>
  openedLoan({ principal: 10000 as MinorUnits }, { more: 50000, paid: 59998 });

const built = ({ form, ctx }: ReturnType<typeof openedLoan>, edit: Partial<LoanForm>) =>
  buildLoan({ ...form, ...edit }, ctx);

/** The text under the amount after a Save was pressed. */
function amountError(opened: ReturnType<typeof openedLoan>, amountText: string) {
  const { problems, form, floorText } = built(opened, { amountText });
  return loanFormErrors(problems, new Set(['amount']), form, floorText, 1).amount;
}

describe('the Loan editor on a Loan with more lent later', () => {
  it('saves a new name when more came back than was first lent', () => {
    expect(built(smallFirst(), { name: 'Sam, car' }).problems).toEqual([]);
  });

  it('takes a first amount of just what came back less what was lent later', () => {
    expect(built(floor700(), { amountText: '700' }).problems).toEqual([]);
  });

  it('refuses one cent under that', () => {
    expect(built(floor700(), { amountText: '699.99' }).problems).toEqual(['amount-below-settled']);
  });

  it('asks for an amount above zero when the later rows cover what came back', () => {
    expect(amountError(smallFirst(), '0')).toBe('Enter an amount above zero');
  });

  it('does not say that the amount must reach all that came back, which is not so', () => {
    const text = amountError(floor700(), '699.99');
    expect(text).toBeDefined();
    expect(text).not.toBe('Enter at least what was already paid or forgiven');
  });
});

describe('the text under the amount, with more lent later', () => {
  it.each([
    ['USD', '700', '699.99', 'Enter at least $700.00 USD'],
    ['JPY', '70000', '69999', 'Enter at least ¥70,000 JPY'],
    ['KWD', '70', '69.999', 'Enter at least 70.000 KWD'],
  ])('%s: saves at the floor and names it one Minor Unit under', (code, at, under, text) => {
    const currency = code as CurrencyCode;
    const { form, ctx } = openedLoan({ currency }, { more: 50000, paid: 120000 });
    const opened = { form, ctx: { ...ctx, info: FORMATTING.findCurrency(currency) } };
    expect(built(opened, { amountText: at }).problems).toEqual([]);
    expect(amountError(opened, under)).toBe(text);
  });

  it('saves a new name on an Installments Loan', () => {
    const opened = openedLoan(
      { principal: 10000 as MinorUnits, ...monthlyPlan(3, '2027-04-10') },
      { more: 50000, paid: 30000 },
    );
    expect(built(opened, { name: 'Sam, car' }).problems).toEqual([]);
  });
});

describe('the Loan editor turning it from Flexible to Installments', () => {
  const plan = (countText: string) => ({ planKind: 'installments' as const, countText });

  it('refuses more Installments than cents left, where no preview can show', () => {
    const { problems, preview } = built(nearlyBack(), plan('4'));
    expect(preview).toBeNull();
    expect(problems).toEqual(['installment-count-required']);
  });

  it('takes a count whose preview shows, and the save makes that plan', () => {
    const opened = nearlyBack();
    const { problems, preview, loan } = built(opened, plan('3'));
    expect(preview).toMatch(/^2 installments of \$0\.01 USD/);
    expect(problems).toEqual([]);
    const { sums } = opened.ctx;
    if (!sums || !loan) throw new Error('no loan built');
    expect(planLoanEdit(sums, loan, [], null)?.map((row) => row.amount)).toEqual([1, 1]);
  });
});
