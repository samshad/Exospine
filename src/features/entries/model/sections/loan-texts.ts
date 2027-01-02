import { LOAN_TEXT } from '@/shared/lib/common-texts';

/** The picker's label (plan §6; story 95). */
export const LOAN_PICKER_TEXT = LOAN_TEXT;

/** The context chip of an Entry linked to a Loan as a payment, before it is saved (row 2). */
export const loanPaymentChipText = (name: string): string => `Payment for: ${name}`;

/** A payment above what is left (03 §2.3.2, story 96). */
export const paymentCapText = (left: string, loan: string, limit: string): string =>
  `Only ${left} is left on ${loan}, so this payment can be at most ${limit}.`;

/** A forgiveness above what is left (03 §2.3.2). */
export const forgiveCapText = (left: string, loan: string, limit: string): string =>
  `Only ${left} is left on ${loan}, so this can forgive at most ${limit}.`;

/** The note on an unlinked Entry that looks like a Loan payment (R34). */
export const DOUBLE_LINK_TEXT =
  'Is this a payment on a loan? Link it, so that it is not entered twice.';
export const CHOOSE_LOAN_TEXT = 'Choose the loan';
/** The same on a Scheduled Entry, which takes no link. */
export const DOUBLE_SCHEDULED_TEXT =
  "If this pays one of your loans, add it on the loan's page instead, so that it is not entered twice.";
