import { describe, expect, it } from 'vitest';
import { planRestore } from '../..';
import { day, loan } from './loan-fixtures';

const archived = loan({
  isArchived: true,
  isPinned: false,
  planKind: 'installments',
  installmentCount: 2,
  archivedInstallmentCount: 2,
  intervalCount: 1,
  intervalUnit: 'monthly',
});

const restore = (over: Partial<Parameters<typeof planRestore>[1]> = {}) =>
  planRestore(archived, {
    remaining: 6000,
    firstOn: day('2026-02-28'),
    startOn: day('2026-03-01'),
    withPlan: true,
    paymentsMade: 0,
    ...over,
  });

describe('a restore and the first due date before the Start date', () => {
  it('refuses it with the plan on and no payment made', () => {
    expect(restore()).toEqual({ ok: false, error: 'first-due-before-start' });
  });

  it('takes the Start date itself', () => {
    expect(restore({ firstOn: day('2026-03-01') }).ok).toBe(true);
  });

  it('takes it once a payment was made: the date is the next due date', () => {
    expect(restore({ paymentsMade: 1 }).ok).toBe(true);
  });

  it('takes it with the plan left off', () => {
    expect(restore({ withPlan: false }).ok).toBe(true);
  });

  it('takes it for a Loan with no Principal row, so no Start date', () => {
    expect(restore({ startOn: null }).ok).toBe(true);
  });

  it('takes it when nothing is left to plan, so no first due date is set', () => {
    expect(restore({ remaining: 0 }).ok).toBe(true);
  });
});
