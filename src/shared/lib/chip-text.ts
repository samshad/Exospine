/** The Budget chip, and the context chip on an Entry that counts toward a Manual Budget. */
export const budgetChipText = (name: string): string => `Budget: ${name}`;

/** The Goal chip on the Entries filter bar. */
export const goalChipText = (name: string): string => `Goal: ${name}`;

/** The Loan chip on the Entries filter bar, and the context chip of a saved loan row (03 §2.3.2 row 2). */
export const loanChipText = (name: string): string => `Loan: ${name}`;

/** The Goal choice's value while no Goal is linked. */
export const NO_GOAL_TEXT = 'No goal';

/** The Loan choice's value while no Loan is linked ("No loan", 03 §2.1.1 filters). */
export const NO_LOAN_TEXT = 'No loan';
