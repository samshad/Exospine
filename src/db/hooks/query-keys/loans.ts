import type { BookScope, CivilDate, LoanId } from '@/domain';

/**
 * Every Loan read carries its amounts, which come from Entries, so they all sit under `['loans', …]`
 * and `LEDGER_REFRESH` refreshes that key with every Entry write. A Loan delete, Undo or restore
 * refreshes it through `BIN_REFRESH`, which includes `LEDGER_REFRESH`.
 */
export const loanKeys = {
  loans: ['loans'] as const,
  loanList: (scope: BookScope) => ['loans', 'list', scope] as const,
  loanArchivedList: (scope: BookScope) => ['loans', 'archived', scope] as const,
  loanTotals: (scope: BookScope, asOf: CivilDate | null = null) =>
    ['loans', 'totals', scope, asOf] as const,
  loan: (id: LoanId) => ['loans', id] as const,
  /** What is stored wrong: on one Loan, or on all of them with null. */
  loanFaults: (id: LoanId | null) => ['loans', 'faults', id] as const,
  /** The ways out of a doubled Loan. */
  loanRepair: (id: LoanId) => ['loans', id, 'repair'] as const,
  lostLoans: ['loans', 'lost'] as const,
  /** The Loan's Start date and waiting Installments (the Loan editor); under `['loans', …]`, so every Loan write refreshes it. */
  loanEditorRows: (id: LoanId) => ['loans', id, 'editor-rows'] as const,
  /** Under `['entries', …]`, so every Entry write and every Loan write (`LEDGER_REFRESH`) refreshes it. */
  loanEntries: (id: LoanId) => ['entries', 'loan-entries', id] as const,
};
