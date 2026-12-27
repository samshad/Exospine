import { describe, expect, it } from 'vitest';
import {
  beforeLoanStart,
  BEFORE_LOAN_START_TEXT,
  checkLoanRowEdit,
  isWaitingInstallment,
  LOAN_PAGE_TEXT,
  planRowEditFollow,
  remainingAfterRowEdit,
  type LoanRowEditContext,
} from '../..';
import { changesOf, day, entryId, loanEntry, m, waiting } from './loan-fixtures';

const ctx = (over: Partial<LoanRowEditContext> = {}): LoanRowEditContext => ({
  startRowId: 'p0',
  startDate: day('2026-01-01'),
  remaining: 6000,
  isArchived: false,
  ...over,
});
const payment = loanEntry({ amount: m(4000) });
const edit = (next: Partial<typeof payment>, over: Partial<LoanRowEditContext> = {}) =>
  checkLoanRowEdit(payment, { ...payment, ...next }, ctx(over));

describe('checkLoanRowEdit (stories 100 to 102)', () => {
  it('allows a payment edit within Remaining plus its own amount', () => {
    expect(edit({ amount: m(10000) })).toBeNull();
    expect(edit({ amount: m(10001) })).toEqual({ reason: 'above-limit', limit: 10000 });
  });

  it('never goes back to Standard or to another loan kind', () => {
    expect(edit({ kind: 'standard' })).toEqual({ reason: 'kind-changed' });
    expect(edit({ kind: 'loan-forgiveness' })).toEqual({ reason: 'kind-changed' });
  });

  it('locks the Principal row and waiting Installments with the Loan page text', () => {
    const start = loanEntry({ id: entryId('p0'), kind: 'loan-principal' });
    expect(checkLoanRowEdit(start, start, ctx())).toEqual({ reason: 'locked' });
    const waitingRow = loanEntry({ status: 'scheduled' });
    expect(isWaitingInstallment(waitingRow)).toBe(true);
    expect(checkLoanRowEdit(waitingRow, waitingRow, ctx())).toEqual({ reason: 'locked' });
    expect(LOAN_PAGE_TEXT).toBe('Change this on the Loan page.');
  });

  it('refuses an amount that is not above zero, and a date before the start', () => {
    expect(edit({ amount: m(0) })).toEqual({ reason: 'amount-invalid' });
    expect(edit({ occurredOn: day('2025-12-31') })).toEqual({ reason: 'before-start' });
  });

  it('limits a forgiveness like a payment', () => {
    const forgiven = loanEntry({ kind: 'loan-forgiveness', amount: m(500) });
    expect(checkLoanRowEdit(forgiven, { ...forgiven, amount: m(6500) }, ctx())).toBeNull();
    expect(checkLoanRowEdit(forgiven, { ...forgiven, amount: m(6501) }, ctx())).toEqual({
      reason: 'above-limit',
      limit: 6500,
    });
  });

  it('lets a more row fall only as far as Remaining allows', () => {
    const more = loanEntry({ id: entryId('p1'), kind: 'loan-principal', amount: m(8000) });
    expect(checkLoanRowEdit(more, { ...more, amount: m(2000) }, ctx())).toBeNull();
    expect(checkLoanRowEdit(more, { ...more, amount: m(1999) }, ctx())).toEqual({
      reason: 'below-limit',
      limit: 2000,
    });
    expect(checkLoanRowEdit(more, { ...more, amount: m(99999) }, ctx())).toBeNull();
  });
});

describe('checkLoanRowEdit as a restore (plan §10 item 11)', () => {
  const restore = (row = payment, over: Partial<LoanRowEditContext> = {}) =>
    checkLoanRowEdit(null, row, ctx(over));

  it('refuses a payment that would push Paid above Started', () => {
    expect(restore()).toBeNull();
    expect(restore(loanEntry({ amount: m(6001) }))).toEqual({ reason: 'above-limit', limit: 6000 });
  });

  it('refuses a payment onto a settled Loan, and any row onto an archived one', () => {
    expect(restore(payment, { remaining: 0 })).toEqual({ reason: 'settled' });
    expect(restore(payment, { isArchived: true })).toEqual({ reason: 'archived' });
  });

  it('refuses a waiting Installment onto a settled Loan', () => {
    const installment = loanEntry({ status: 'scheduled' });
    expect(restore(installment, { remaining: 0 })).toEqual({ reason: 'settled' });
    expect(restore(installment)).toBeNull();
  });

  it('restores a more row onto a settled Loan', () => {
    expect(restore(loanEntry({ kind: 'loan-principal' }), { remaining: 0 })).toBeNull();
  });
});

describe('planRowEditFollow (story 101, plan §10 item 10)', () => {
  const rows = [waiting('i1', '2026-03-01', 3000), waiting('i2', '2026-04-01', 3000)];
  const follow = (stored: number | null, next: number, kind = 'loan-payment' as const) =>
    changesOf(
      planRowEditFollow({
        stored: stored === null ? null : { amount: m(stored) },
        next: { kind, amount: m(next) },
        waiting: rows,
        remaining: 100000,
      }),
    );

  it('moves a smaller payment onto the last Installment', () => {
    expect(follow(4000, 3000)).toEqual(['i2:4000']);
  });

  it('trims the last Installments for a bigger payment or forgiveness', () => {
    expect(follow(1000, 4500)).toEqual(['i2:x', 'i1:2500']);
    expect(follow(1000, 1500, 'loan-forgiveness' as never)).toEqual(['i2:2500']);
  });

  it('leaves the Installments alone for a more row, or an unchanged amount', () => {
    expect(follow(1000, 4000, 'loan-principal' as never)).toEqual([]);
    expect(follow(1000, 1000)).toEqual([]);
  });

  it('removes them all when the edit settles the Loan', () => {
    const changes = planRowEditFollow({
      stored: { amount: m(1000) },
      next: { kind: 'loan-payment', amount: m(2000) },
      waiting: rows,
      remaining: 1000,
    });
    expect(changesOf(changes)).toEqual(['i1:x', 'i2:x']);
  });
});

describe('remainingAfterRowEdit', () => {
  it('moves Remaining by the amount difference, never below zero', () => {
    expect(remainingAfterRowEdit(5000, { amount: m(1000) }, { amount: m(3000) })).toBe(3000);
    expect(remainingAfterRowEdit(5000, null, { amount: m(2000) })).toBe(3000);
    expect(remainingAfterRowEdit(1000, null, { amount: m(2000) })).toBe(0);
  });
});

describe('beforeLoanStart', () => {
  it('is true only for a date earlier than a known start', () => {
    expect(beforeLoanStart(day('2025-12-31'), day('2026-01-01'))).toBe(true);
    expect(beforeLoanStart(day('2026-01-01'), day('2026-01-01'))).toBe(false);
    expect(beforeLoanStart(day('2025-12-31'), null)).toBe(false);
    expect(beforeLoanStart(day('2025-12-31'), undefined)).toBe(false);
  });

  it('has words that ask for a date on or after the start', () => {
    expect(BEFORE_LOAN_START_TEXT).toBe("Pick a date on or after the loan's start date.");
  });
});
