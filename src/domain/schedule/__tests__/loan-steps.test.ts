import { describe, expect, it } from 'vitest';
import {
  type AccountId,
  type AutoPaySettings,
  type Entry,
  loanPassSteps,
  loanStepOf,
  type MinorUnits,
  planAutoPay,
  planBatchPay,
} from '../..';
import { category } from '../../__tests__/standard-entry-fixtures';
import { account, day, homeBook, id, idSource, NOW, waiting } from './schedule-fixtures';

/** A waiting Installment of Loan `loan` due `dueOn`, 250.00, in no Account. */
const installment = (rowId: string, dueOn: string, over: Partial<Entry> = {}): Entry =>
  waiting({
    id: id(rowId),
    kind: 'loan-payment',
    loanId: 'loan-1',
    accountId: null,
    categoryId: null,
    scheduleKind: 'upcoming',
    repeatEvery: null,
    repeatUnit: null,
    seriesId: null,
    amount: 25000 as Entry['amount'],
    occurredOn: day(dueOn),
    dueOn: day(dueOn),
    ...over,
  });

const blocks = { accounts: [account()], books: [homeBook()], categories: [category('food')] };
const pass = { ...blocks, today: day('2027-02-20'), originalDay: false, eligible: () => true };
const settings = (over: Partial<AutoPaySettings> = {}): AutoPaySettings => ({
  upcoming: true,
  repeating: true,
  subscriptions: true,
  originalDay: false,
  ...over,
});
const auto = (rows: Entry[], over: Partial<AutoPaySettings> = {}) =>
  planAutoPay(rows, {
    ...blocks,
    settings: settings(over),
    today: day('2027-02-20'),
    fallbackId: idSource(),
    states: new Map(),
    now: NOW,
  });

describe('loanStepOf on an Installment', () => {
  const paidOn = day('2027-02-12');

  it('pays with the row amount, the given date and the row Account (null for No account)', () => {
    expect(loanStepOf(installment('i1', '2027-02-10'), paidOn, null)).toEqual({
      step: 'loan',
      rowId: 'i1',
      loanId: 'loan-1',
      amount: 25000,
      interest: 0,
      paidOn: '2027-02-12',
      accountId: null,
      seen: { currency: 'USD', direction: 'outflow' },
    });
  });

  it('takes the editor amount and the row Account', () => {
    const row = installment('i1', '2027-02-10', { accountId: 'chq' as AccountId });
    expect(loanStepOf(row, paidOn, 20000 as MinorUnits)).toMatchObject({
      step: 'loan',
      amount: 20000,
      accountId: 'chq',
    });
  });

  it('has the row interest, and zero when that is above a typed amount', () => {
    const row = installment('i1', '2027-02-10', { loanInterestAmount: 4667 as MinorUnits });
    expect(loanStepOf(row, paidOn, null)).toMatchObject({ interest: 4667 });
    expect(loanStepOf(row, paidOn, 4667 as MinorUnits)).toMatchObject({ interest: 4667 });
    expect(loanStepOf(row, paidOn, 4666 as MinorUnits)).toMatchObject({ interest: 0 });
  });

  it('is nothing for any other row', () => {
    expect(loanStepOf(waiting(), paidOn, null)).toBeNull();
  });
});

describe('loanPassSteps', () => {
  it('takes the oldest due Installment of each Loan, one step per Loan', () => {
    const rows = [
      installment('b2', '2027-02-10'),
      installment('b1', '2027-01-10'),
      installment('o1', '2027-02-01', { loanId: 'loan-2' }),
      installment('late', '2027-03-10'),
    ];
    expect(loanPassSteps(rows, pass).map((step) => step.rowId)).toEqual(['b1', 'o1']);
  });

  it('leaves out blocked, skipped and ineligible rows and takes the next one', () => {
    const rows = [installment('b1', '2027-01-10'), installment('b2', '2027-02-10')];
    const skip = new Set([id('b1')]);
    expect(loanPassSteps(rows, { ...pass, skip }).map((step) => step.rowId)).toEqual(['b2']);
    const closed = [account({ isClosed: true })];
    const onClosed = rows.map((row) => ({ ...row, accountId: closed[0]?.id ?? null }));
    expect(loanPassSteps(onClosed, { ...pass, accounts: closed })).toEqual([]);
    expect(loanPassSteps(rows, { ...pass, eligible: () => false })).toEqual([]);
  });

  it('dates a payment on its Due date with original day on, else today', () => {
    const rows = [installment('b1', '2027-01-10')];
    expect(loanPassSteps(rows, pass)[0]?.paidOn).toBe('2027-02-20');
    expect(loanPassSteps(rows, { ...pass, originalDay: true })[0]?.paidOn).toBe('2027-01-10');
  });
});

describe('planBatchPay with Installments', () => {
  const ctx = { ...blocks, today: day('2027-02-20'), kinds: ['upcoming'] as const };

  it('hands them over as loan steps, not plans', () => {
    const result = planBatchPay([installment('b1', '2027-01-10')], {
      ...ctx,
      fallbackId: idSource(),
      now: NOW,
    });
    expect(result.plans).toEqual([]);
    expect(result.loans.map((step) => [step.rowId, step.paidOn])).toEqual([['b1', '2027-02-20']]);
    expect(result.blocked).toBe(0);
  });

  it('counts a blocked Installment as not paid', () => {
    const closed = account({ isClosed: true });
    const row = installment('b1', '2027-01-10', { accountId: closed.id });
    const result = planBatchPay([row], {
      ...ctx,
      accounts: [closed],
      fallbackId: idSource(),
      now: NOW,
    });
    expect(result).toMatchObject({ plans: [], loans: [], blocked: 1 });
  });
});

describe('planAutoPay with Installments', () => {
  const rows = [installment('b1', '2027-01-10')];

  it('plans nothing and pays nothing with the Upcoming switch off', () => {
    expect(auto(rows, { upcoming: false })).toMatchObject({ plans: [], loans: [], paid: 0 });
  });

  it('returns the first pass of loan steps with it on, dated by the original-day setting', () => {
    expect(auto(rows).loans.map((step) => step.paidOn)).toEqual(['2027-02-20']);
    expect(auto(rows, { originalDay: true }).loans.map((step) => step.paidOn)).toEqual([
      '2027-01-10',
    ]);
  });
});
