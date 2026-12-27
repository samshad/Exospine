import { createLoanStatements } from '@/db/repositories/loan-writes-repository';
import { entrySeed, testEntry, testLoan } from '@/db/testing';
import type { Statement } from '@/db';
import type { BookId, CategoryId, CivilDate, EntryId, LoanId, MinorUnits } from '@/domain';
import { HOME_BOOK_ID, utcMillis } from '@/domain';

const day = (value: string) => value as CivilDate;

/**
 * A borrowed Loan of four monthly Installments of 250.00 from 5 Dec 2026 (the first is due before
 * 12 Dec, "today" in the Schedule tests). Row ids are i1 (Principal), i2 to i5 (Installments).
 */
export function installmentLoanSeed(
  loanId = 'l1',
  bookId: BookId = HOME_BOOK_ID,
  idPrefix = 'i',
): Statement[] {
  let count = 0;
  return createLoanStatements(
    testLoan({
      id: loanId as LoanId,
      bookId,
      name: 'Car loan',
      direction: 'borrowed',
      planKind: 'installments',
      installmentCount: 4,
      intervalCount: 1,
      intervalUnit: 'monthly',
      firstDueDate: day('2026-12-05'),
      countedCategoryId: 'cat-transport' as CategoryId,
    }),
    day('2026-11-01'),
    () => `${idPrefix}${String((count += 1))}` as EntryId,
    utcMillis(1),
  );
}

/** One waiting Installment of `installmentLoanSeed` is 200.00 now, so a Respread has work to do. */
export const makeUneven = (): Statement => ({
  sql: `UPDATE entries SET amount = 20000, updated_at = updated_at + 1
    WHERE id = (SELECT id FROM entries WHERE loan_id = 'l1' AND status = 'scheduled'
      ORDER BY occurred_on DESC LIMIT 1)`,
});

/** A waiting bill due 10 Dec 2026 that has nothing to do with a Loan. */
export const rentBill = () =>
  testEntry({
    id: 'rent' as EntryId,
    title: 'Rent',
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day('2026-12-10'),
    dueOn: day('2026-12-10'),
  });

/**
 * A Loan with only 100.00 left and one waiting Installment of 250.00 (changed after the create),
 * which the loan rule refuses because it is more than what is left, beside the `rentBill`.
 */
export function overdrawnInstallmentSeed(): Statement[] {
  const ids = ['p2', 'w2'];
  let count = 0;
  return [
    ...createLoanStatements(
      testLoan({
        id: 'l2' as LoanId,
        name: 'Bike loan',
        direction: 'borrowed',
        principal: 10000 as MinorUnits,
        planKind: 'installments',
        installmentCount: 1,
        intervalCount: 1,
        intervalUnit: 'monthly',
        firstDueDate: day('2026-12-10'),
        countedCategoryId: 'cat-transport' as CategoryId,
      }),
      day('2026-11-01'),
      () => ids[count++] as EntryId,
      utcMillis(1),
    ),
    { sql: "UPDATE entries SET amount = 25000 WHERE id = 'w2'", params: [] },
    ...entrySeed([rentBill()]),
  ];
}
