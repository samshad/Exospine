import type { Migration } from './migrate';

/**
 * The interest or fees in one Loan Payment, and on a Loan where they count and what is paid each
 * time. Additive: every column may be empty and no saved row is rewritten. Its number sits below
 * migrations already live, so it also runs on a database that has those.
 */
export const migration0333LoanInterest: Migration = {
  id: '0333-loan-interest',
  statements: [
    `ALTER TABLE entries ADD COLUMN loan_interest_amount INTEGER`,
    `ALTER TABLE loans ADD COLUMN interest_category_id TEXT`,
    `ALTER TABLE loans ADD COLUMN installment_payment_amount INTEGER`,
  ],
};
