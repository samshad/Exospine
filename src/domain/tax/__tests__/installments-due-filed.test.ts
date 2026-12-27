import { describe, expect, it } from 'vitest';

import { type EntryId, installmentsDueFiled } from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';
import { id, waiting } from '../../schedule/__tests__/schedule-fixtures';

const installment = (name: string, loanId: string, dueOn: string) =>
  waiting({
    id: id(name),
    kind: 'loan-payment',
    loanId,
    scheduleKind: 'repeating',
    occurredOn: day(dueOn),
    dueOn: day(dueOn),
  });
const context = {
  accounts: [],
  books: [],
  categories: [],
  today: day('2026-12-10'),
  originalDay: false,
  eligible: () => true,
};

describe('installmentsDueFiled', () => {
  const rows = [
    installment('a2', 'l1', '2026-12-05'),
    installment('a1', 'l1', '2026-11-05'),
    installment('a3', 'l1', '2027-01-05'),
    installment('b1', 'l2', '2026-12-10'),
  ];

  it('takes every due Installment of each Loan, oldest first, as posted today', () => {
    const due = installmentsDueFiled(rows, context);
    expect(due.map((row) => [row.id, row.status, row.occurredOn])).toEqual([
      ['a1', 'posted', '2026-12-10'],
      ['b1', 'posted', '2026-12-10'],
      ['a2', 'posted', '2026-12-10'],
    ]);
  });

  it('dates each on its Due date with originalDay, and leaves out the skipped', () => {
    const skip = new Set(['b1' as EntryId, 'a2' as EntryId]);
    const due = installmentsDueFiled(rows, { ...context, originalDay: true, skip });
    expect(due.map((row) => [row.id, row.occurredOn])).toEqual([['a1', '2026-11-05']]);
  });
});
