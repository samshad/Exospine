import { entrySeed, testEntry } from '@/db/testing';
import { loanStatement, testLoan } from '@/db/testing/loan-fixture';
import type { Statement } from '@/db';
import type { CivilDate, Loan, LoanId } from '@/domain';

export const LOAN = 'l-1' as LoanId;

/** A scheduled Installment of the seeded Loan, 250.00 unless `amount` says otherwise. */
export const waitingRow = (id: string, due: string, amount = 25000) =>
  testEntry({
    id: id as never,
    kind: 'loan-payment',
    loanId: LOAN,
    amount: amount as never,
    status: 'scheduled',
    occurredOn: due as CivilDate,
    dueOn: due as CivilDate,
    scheduleKind: 'upcoming',
  });

/** A posted payment of the seeded Loan. */
export const paymentRow = (id: string, amount: number) =>
  testEntry({ id: id as never, kind: 'loan-payment', loanId: LOAN, amount: amount as never });

/** A 1000.00 Loan (override any field), the given rows, then any extra statements. */
export const loanSeed = (
  loan: Partial<Loan>,
  rows: readonly ReturnType<typeof testEntry>[] = [],
  extra: readonly Statement[] = [],
): readonly Statement[] => [
  loanStatement(testLoan({ id: LOAN, name: 'Car loan', ...loan })),
  ...entrySeed(rows),
  ...extra,
];
