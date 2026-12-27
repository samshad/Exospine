import type { Migration } from './migrate';

/**
 * The optional target date of a Flexible Loan (03 §2.5.15 "The target date is before the start
 * date"; plan §10 item 8). Additive: it joins the `loans` table 0330 made, null when none is set.
 */
export const migration0331LoanTargetDate: Migration = {
  id: '0331-loan-target-date',
  statements: [`ALTER TABLE loans ADD COLUMN target_date TEXT`],
};
