/**
 * What the interest field of a Loan payment says.
 * Import this file by its path, not through the barrel, so it stays out of the main chunk.
 */
export const INTEREST_LABEL = 'Interest or fees in this payment';
export const INTEREST_ABOVE_PAYMENT_TEXT = "Interest or fees can't be more than the payment.";
export const COUNT_AS_INTEREST_TEXT = 'Yes, count it as interest or fees';
export const INTEREST_UNDER_LABEL = 'Count interest and fees under';
export const CHOOSE_CATEGORY_TEXT = 'Choose a category';
export const NO_CATEGORY_TEXT = 'There is no category for these payments yet. Add one first.';

/** "$833.33 goes to the loan.": the amount is already formatted. */
export const goesToLoanText = (amount: string): string => `${amount} goes to the loan.`;

/** The question for a payment above what is left: both amounts are already formatted. */
export const overLeftText = (left: string, other: string): string =>
  `Only ${left} left. Is the other ${other} interest or fees?`;

/** "includes $46.67 interest or fees": the amount is already formatted. */
export const includesInterestText = (amount: string): string =>
  `includes ${amount} interest or fees`;
