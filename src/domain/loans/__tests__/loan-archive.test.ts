import { describe, expect, it } from 'vitest';
import { planArchive, planRestore } from '../..';
import { changesOf, day, loan, m, waiting } from './loan-fixtures';

const rows = [waiting('i1', '2026-03-01', 3000), waiting('i2', '2026-04-01', 3000)];
const archivedLoan = (over = {}) =>
  loan({
    isArchived: true,
    isPinned: false,
    planKind: 'installments',
    installmentCount: 2,
    archivedInstallmentCount: 2,
    intervalCount: 1,
    intervalUnit: 'monthly',
    ...over,
  });
const restore = (over: Record<string, unknown> = {}, l = archivedLoan()) =>
  planRestore(l, {
    remaining: 6000,
    firstOn: day('2026-06-30'),
    withPlan: true,
    paymentsMade: 0,
    startOn: null,
    ...over,
  });

describe('planArchive (story 91)', () => {
  it('removes waiting Installments for good and stores their count', () => {
    const result = planArchive(loan({ planKind: 'installments' }), rows);
    expect(result.ok && changesOf(result.value.changes)).toEqual(['i1:x', 'i2:x']);
    expect(result.ok && result.value.archivedInstallmentCount).toBe(2);
  });

  it('keeps a Flexible Loan scheduled payments', () => {
    expect(planArchive(loan(), rows)).toEqual({
      ok: true,
      value: { changes: [], archivedInstallmentCount: null },
    });
  });

  it('refuses an Archived Loan', () => {
    expect(planArchive(loan({ isArchived: true }), rows)).toEqual({ ok: false, error: 'archived' });
  });
});

describe('planRestore (story 92, plan §10 item 12)', () => {
  it('spreads what is left over the stored count from the first due date', () => {
    const result = restore();
    if (!result.ok) throw new Error('refused');
    expect(result.value.patch).toEqual({
      isArchived: false,
      isPinned: true,
      planKind: 'installments',
      installmentCount: 2,
      archivedInstallmentCount: null,
      firstDueDate: day('2026-06-30'),
      installmentPaymentAmount: null,
    });
    expect(result.value.created.map((i) => `${i.dueOn}:${String(i.amount)}`)).toEqual([
      '2026-06-30:3000',
      '2026-07-30:3000',
    ]);
  });

  it('stores the total count: 3 paid and 9 waiting make 12, and the first due date stays', () => {
    const result = restore(
      { paymentsMade: 3 },
      archivedLoan({ installmentCount: 12, archivedInstallmentCount: 9 }),
    );
    expect(result.ok && result.value.patch.installmentCount).toBe(12);
    expect(result.ok && result.value.patch).not.toHaveProperty('firstDueDate');
  });

  it('restores without plan: Flexible, no Installments', () => {
    const result = restore({ withPlan: false });
    expect(result.ok && result.value.patch.planKind).toBe('flexible');
    expect(result.ok && result.value.created).toEqual([]);
  });

  it('becomes Flexible when nothing is left, or too little for the count', () => {
    for (const remaining of [0, 1]) {
      const result = restore({ remaining });
      expect(result.ok && result.value.patch).toMatchObject({
        planKind: 'flexible',
        installmentCount: null,
        isPinned: true,
      });
    }
  });

  it('restores a Flexible Loan with no stored count as it was, pinned again', () => {
    const result = restore(
      {},
      archivedLoan({ planKind: 'flexible', archivedInstallmentCount: null }),
    );
    expect(result.ok && result.value.patch.planKind).toBe('flexible');
  });

  it('refuses a Loan that is not archived', () => {
    expect(restore({}, loan())).toEqual({ ok: false, error: 'not-archived' });
  });
});

describe('planRestore and the amount paid each time (#796)', () => {
  const restored = (payEach: number, over: Record<string, unknown> = {}) => {
    const result = restore(over, archivedLoan({ installmentPaymentAmount: m(payEach) }));
    if (!result.ok) throw new Error('refused');
    return {
      stored: result.value.patch.installmentPaymentAmount,
      rows: result.value.created.map((i) => [i.amount, i.interest]),
    };
  };

  it('turns the plan back on with the stored amount (story 55)', () => {
    expect(restored(3500)).toEqual({
      stored: 3500,
      rows: [
        [3500, 500],
        [3500, 500],
      ],
    });
  });

  it('writes a share above the stored amount with no interest (story 56)', () => {
    expect(restored(2000)).toEqual({
      stored: 2000,
      rows: [
        [3000, null],
        [3000, null],
      ],
    });
  });

  it('drops the stored amount when the Loan comes back as Flexible', () => {
    expect(restored(3500, { withPlan: false })).toEqual({ stored: null, rows: [] });
  });
});
