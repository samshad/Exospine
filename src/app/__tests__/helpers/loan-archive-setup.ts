import type { Statement } from '@/db';
import type { CivilDate, Loan, MinorUnits } from '@/domain';

import { savedLoan } from './loan-editor-setup';

/** An Installments Loan of 4 waiting monthly Installments (no payments). */
export const INSTALLMENTS: Partial<Loan> = {
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: '2027-01-10' as CivilDate,
  monthlyPayment: 25000 as MinorUnits,
};

/** The seed is written unarchived (a create does that); this archives it, as the app would have. */
const archive = (count: number | null): Statement => ({
  sql: 'UPDATE loans SET is_archived = 1, is_pinned = 0, archived_installment_count = ?',
  params: [count],
});

/** A Loan archived from a 4-installment plan: Flexible now, with the count remembered. */
export const ARCHIVED_PLAN: Statement[] = [
  ...savedLoan({ intervalCount: 1, intervalUnit: 'monthly' }),
  archive(4),
];

/** An archived Flexible Loan: no plan to turn back on. */
export const ARCHIVED_FLEXIBLE: Statement[] = [...savedLoan(), archive(null)];

/** The Loan row read back, with the waiting Installments it has left. */
export async function loanState(
  rows: () => Promise<{ kind: string; status: string }[]>,
): Promise<{ waiting: number; all: number }> {
  const all = await rows();
  return { waiting: all.filter((r) => r.status === 'scheduled').length, all: all.length };
}
