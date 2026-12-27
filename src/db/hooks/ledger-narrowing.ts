import type { ReportNarrowing } from '../repositories/report-narrowing-sql';

/**
 * The narrowing of a ledger report's reads and CSV: every Entry stays, and a Category choice finds a
 * financed start by its Loan's Category, as in the other reports (ADR 0056).
 */
export const LEDGER_NARROWING: ReportNarrowing = {
  bookIds: null,
  tax: { kind: 'any' },
  taxRate: null,
  everyEntry: true,
};
