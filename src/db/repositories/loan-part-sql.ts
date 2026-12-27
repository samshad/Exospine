/**
 * `loanPartOf` in SQL, over `entries e`: the amount less the interest. The only SQL form of it.
 * Imported only by repositories outside the entry file.
 */
export const LOAN_PART_SQL = '(e.amount - COALESCE(e.loan_interest_amount, 0))';
