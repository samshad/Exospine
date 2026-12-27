import { describe, expect, it } from 'vitest';

import type { CategoryId } from '../../categories/category';
import type { CivilDate } from '../../dates/civil-date';
import { standardEntry } from '../../__tests__/standard-entry-fixtures';
import { utcMillis } from '../../dates/instant';
import type { Entry, EntryId } from '../../entries/entry';
import type { WaitingInstallment } from '../installment-changes';
import {
  editedInstallments,
  loanInterval,
  loanSplitInput,
  planLoanEdit,
  planRespreadFor,
  respreadChangesNothing,
} from '../loan-edit-plan';
import { loan, m } from './loan-fixtures';

const d = (s: string) => s as CivilDate;
const categoryId = 'c1' as CategoryId;
const row = (id: string, dueOn: string, amount: number): WaitingInstallment => ({
  id: id as EntryId,
  dueOn: d(dueOn),
  amount: m(amount),
  interest: null,
});
const plan = loan({
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: null,
  intervalUnit: null,
  firstDueDate: d('2027-01-10'),
});

describe('loanInterval and loanSplitInput', () => {
  it('hands the stored amount paid each time to the split (#796)', () => {
    const stored = { ...plan, installmentPaymentAmount: m(880) };
    const input = loanSplitInput(stored, m(100), d('2027-01-10'));
    expect(input.ok && input.value.payEach).toBe(880);
  });

  it('reads a missing interval as every month', () => {
    expect(loanInterval(plan)).toEqual({ every: 1, unit: 'monthly' });
  });

  it('refuses a Flexible Loan, a missing first date and a Remaining too large', () => {
    expect(loanSplitInput(loan(), m(100), d('2027-01-10'))).toEqual({
      ok: false,
      error: 'not-installments',
    });
    expect(loanSplitInput(plan, m(100), null)).toEqual({ ok: false, error: 'not-installments' });
    expect(loanSplitInput(plan, 'too-large', d('2027-01-10'))).toEqual({
      ok: false,
      error: 'too-large',
    });
  });
});

describe('planRespreadFor', () => {
  const open = { loan: plan, remaining: m(5000), paymentsMade: 0 };
  const waiting = [row('a', '2027-03-10', 3000), row('b', '2027-02-10', 3000)];

  it('starts at the soonest waiting date over as many as wait', () => {
    const result = planRespreadFor(open, waiting);
    expect(result.ok && result.value.created.map((r) => `${r.dueOn}:${String(r.amount)}`)).toEqual([
      '2027-02-10:2500',
      '2027-03-10:2500',
    ]);
  });

  it('refuses an archived or Flexible Loan', () => {
    const archived = { ...open, loan: { ...plan, isArchived: true } };
    expect(planRespreadFor(archived, waiting)).toEqual({
      ok: false,
      error: 'archived',
    });
    expect(planRespreadFor({ ...open, loan: loan() }, waiting)).toEqual({
      ok: false,
      error: 'not-installments',
    });
  });

  it('refuses a settled Loan as settled', () => {
    expect(planRespreadFor({ ...open, remaining: m(0) }, [])).toEqual({
      ok: false,
      error: 'settled',
    });
  });
});

describe('respreadChangesNothing', () => {
  const entry = (id: string, over: Partial<Entry> = {}) =>
    standardEntry({ id: id as EntryId, ...over });
  const made = [entry('new1'), entry('new2')];

  it('is true when only the ids and the two times differ, and lists hold the same', () => {
    const times = { createdAt: utcMillis(5), updatedAt: utcMillis(6) };
    const waiting = [entry('a', { ...times, excludedBudgetIds: [] }), entry('b', times)];
    expect(respreadChangesNothing(made, waiting)).toBe(true);
  });

  it('is false for another number of rows', () => {
    expect(respreadChangesNothing(made, [entry('a')])).toBe(false);
    expect(respreadChangesNothing(made, [entry('a'), entry('b'), entry('c')])).toBe(false);
  });

  const own = ['id', 'createdAt', 'updatedAt'];
  const others = Object.keys(standardEntry()).filter((field) => !own.includes(field));
  it.each(others)('is false when only %s of one row differs', (field) => {
    const other = field === 'excludedBudgetIds' ? ['b1'] : 'another';
    expect(respreadChangesNothing(made, [entry('a'), { ...entry('b'), [field]: other }])).toBe(
      false,
    );
  });
});

describe('planLoanEdit', () => {
  const sums = {
    loan: { ...plan, principal: m(40000) },
    started: m(40000),
    paid: m(10000),
    forgiven: m(0),
    paymentsMade: 1,
    otherRows: 1,
  };
  const waiting = [
    row('a', '2027-02-10', 10000),
    row('b', '2027-03-10', 10000),
    row('c', '2027-04-10', 10000),
  ];

  it('keeps the waiting Installments when nothing about the plan or amount changed', () => {
    expect(planLoanEdit(sums, { ...sums.loan, name: 'Renamed' }, waiting, null)).toBeNull();
  });

  const withInterest = waiting.map((one) => ({ ...one, interest: m(500) }));

  it('tells two plans apart that differ only in interest (#795)', () => {
    const monthly = { ...sums.loan, intervalCount: 1 };
    expect(planLoanEdit(sums, monthly, waiting, null)).toBeNull();
    const made = planLoanEdit(sums, monthly, withInterest, null);
    expect(made?.map((r) => r.amount)).toEqual([10000, 10000, 10000]);
  });

  const paying = (payEach: number | null) => ({
    ...sums.loan,
    installmentPaymentAmount: payEach === null ? null : m(payEach),
  });
  const rowsAt = (amount: number, interest: number | null) =>
    waiting.map((one) => ({
      ...one,
      amount: m(amount),
      interest: interest === null ? null : m(interest),
    }));

  it.each([
    ['setting', null, rowsAt(10000, null), 11000, [11000, 1000]],
    ['changing', 11000, rowsAt(11000, 1000), 12000, [12000, 2000]],
    ['clearing', 11000, rowsAt(11000, 1000), null, [10000, null]],
  ])(
    'makes a new set on %s the amount paid each time (story 58)',
    (_, stored, rows, next, made) => {
      const current = { ...sums, loan: paying(stored) };
      const result = planLoanEdit(current, paying(next), rows, null);
      expect(result?.map((r) => [r.amount, r.interest])).toEqual([made, made, made]);
    },
  );

  it('makes no new set for a new name or another interest Category (#796)', () => {
    const current = { ...sums, loan: paying(11000) };
    const renamed = { ...paying(11000), name: 'Renamed', interestCategoryId: categoryId };
    // Rows a new set would replace, so that keeping them shows none was made.
    expect(planLoanEdit(current, renamed, rowsAt(9000, null), null)).toBeNull();
  });

  it('shows the interest of the rows that stay (#795)', () => {
    const rows = editedInstallments(sums, sums.loan, withInterest);
    expect(rows?.map((r) => r.interest)).toEqual([500, 500, 500]);
  });

  it('respreads over the waiting count from the soonest waiting date', () => {
    const result = planLoanEdit(sums, { ...sums.loan, intervalCount: 2 }, waiting, null);
    expect(result?.map((r) => r.dueOn)).toEqual(['2027-02-10', '2027-04-10', '2027-06-10']);
    expect(result?.map((r) => r.amount)).toEqual([10000, 10000, 10000]);
  });

  it('reads a new count as total payments: 4 saved, 1 paid, count 3 leaves 2 waiting', () => {
    const result = planLoanEdit(sums, { ...sums.loan, installmentCount: 3 }, waiting, null);
    expect(result?.map((r) => r.dueOn)).toEqual(['2027-02-10', '2027-03-10']);
    expect(result?.map((r) => r.amount)).toEqual([15000, 15000]);
  });

  it('starts after the last payment made when none waits, and keeps money that is owed planned', () => {
    const allPaid = { ...sums, paid: m(40000), started: m(60000), paymentsMade: 4, otherRows: 5 };
    const more = planLoanEdit(allPaid, { ...sums.loan, installmentCount: 6 }, [], null);
    expect(more?.map((r) => r.dueOn)).toEqual(['2027-05-10', '2027-06-10']);
    expect(more?.map((r) => r.amount)).toEqual([10000, 10000]);
    expect(planLoanEdit(allPaid, { ...sums.loan, installmentCount: 3 }, [], null)).toBeNull();
    // The count is used up and was not changed: one Installment for all that is owed.
    expect(
      planLoanEdit(allPaid, { ...sums.loan, installmentCount: 4, intervalCount: 2 }, [], null),
    ).toEqual([{ dueOn: '2027-05-10', amount: 20000, interest: null }]);
    expect(
      planLoanEdit(allPaid, { ...sums.loan, principal: m(60000) }, [], {
        from: m(40000),
        to: m(60000),
      }),
    ).toEqual([{ dueOn: '2027-05-10', amount: 40000, interest: null }]);
  });

  it('spreads over the new count from the new first due date when nothing is paid', () => {
    const none = [
      row('a', '2027-01-10', 10000),
      row('b', '2027-02-10', 10000),
      row('c', '2027-03-10', 10000),
      row('d', '2027-04-10', 10000),
    ];
    const result = planLoanEdit(
      { ...sums, paid: m(0), paymentsMade: 0 },
      { ...sums.loan, installmentCount: 2, firstDueDate: d('2027-05-10') },
      none,
      null,
    );
    expect(result?.map((r) => r.dueOn)).toEqual(['2027-05-10', '2027-06-10']);
    expect(result?.map((r) => r.amount)).toEqual([20000, 20000]);
  });

  it('brings back Installments deleted unpaid: the count less those made, from the soonest waiting', () => {
    const gone = [row('c', '2027-04-10', 10000)];
    const result = planLoanEdit(
      { ...sums, paymentsMade: 1 },
      { ...sums.loan, principal: m(50000) },
      gone,
      {
        from: m(40000),
        to: m(50000),
      },
    );
    expect(result?.map((r) => r.dueOn)).toEqual(['2027-04-10', '2027-05-10', '2027-06-10']);
    expect(result?.map((r) => r.amount)).toEqual([13333, 13333, 13334]);
  });

  it('a Flexible Loan turned Installments counts its payments made, from the new first due date', () => {
    const flexible = {
      ...sums,
      loan: { ...sums.loan, planKind: 'flexible' as const },
      paymentsMade: 2,
    };
    const result = planLoanEdit(
      flexible,
      { ...sums.loan, installmentCount: 5, firstDueDate: d('2027-06-10') },
      [],
      null,
    );
    expect(result?.map((r) => r.dueOn)).toEqual(['2027-06-10', '2027-07-10', '2027-08-10']);
    expect(result?.map((r) => r.amount)).toEqual([10000, 10000, 10000]);
  });

  it('removes the plan of a Loan turned Flexible', () => {
    expect(planLoanEdit(sums, { ...sums.loan, planKind: 'flexible' }, waiting, null)).toEqual([]);
  });
});
