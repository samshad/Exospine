import { type LoanId, TO_PAY_TEXT } from '@/domain';

/** The one home of the Loan list texts and addresses (plan §6, §10; spec #26 stories 54 to 60). */
/** "Loans" and the New button's "Loan" (03 §2.5.16) live in common-texts, shared with the Plan and Entry editor. */
export { LOAN_TEXT as LOAN_BUTTON_TEXT, LOANS_TEXT } from '@/shared/lib/common-texts';
export const LOANS_SUBTITLE = 'Money you lent or borrowed.';
export const SEE_ALL_LOANS_TEXT = 'See all loans';
export const NO_LOANS_TEXT = 'No loans yet';
export const NEW_LOAN_TEXT = 'New loan';
export const EDIT_LOAN_TEXT = 'Edit loan';
export const RESPREAD_TEXT = 'Respread';
/** On the card of a Loan that is stored wrong; its page says what is wrong. */
export const NEEDS_LOOK_TEXT = 'Needs a look';
export const LOAD_FAILED_LOANS_TEXT = 'Could not load your loans.';
export const SEARCH_LOANS_TEXT = 'Search loans...';
/** The accessible name of the All | Lent | Borrowed control (non-spec, F1 handoff). */
export const FILTER_LOANS_TEXT = 'Filter loans';

export { BORROWED_TEXT, LENT_TEXT } from '@/shared/lib/loan-text';
export const SETTLED_TEXT = 'Settled';

export const NOTHING_OWED_TEXT = 'Nothing owed either way';
export const YOU_OWE_TEXT = 'You owe';
export const YOURE_OWED_TEXT = "You're owed";

export const LOANS_PATH = '/plan/loans';
export const LOANS_MANAGE_PATH = '/plan/loans/manage';
export const NEW_LOAN_PATH = '/plan/loans/new';
/** The Loan page address. */
export const loanPath = (id: LoanId): string => `/plan/loans/${id}`;

export const NO_LOANS_MATCH_TEXT = 'No loans match';
/** The list's empty-search line (03 §2.5.16). */
export const noLoansMatchText = (search: string): string => `No loans match "${search}"`;

/** "To pay $50.00", "To collect $50.00" or "All settled": the right side of a card and Manage row. */
export const STATUS_WORDS = {
  pay: TO_PAY_TEXT,
  collect: 'To collect',
  settled: 'All settled',
} as const;

/** The Loan page (stories 77 to 81; 03 §2.5.17). */
export const COLLECTED_TEXT = 'Collected';
export const PAID_TEXT = 'Paid';
export const BALANCE_LEFT_TEXT = 'Balance Left';
export const ORIGINAL_LOAN_TEXT = 'Original Loan';
export const INTEREST_AND_FEES_TEXT = 'Interest and fees';
export const LOAN_GONE_TEXT = 'This loan no longer exists.';
export const NO_ENTRIES_TEXT = 'No entries found';
export const RECORD_PAYMENT_TEXT = 'Record Payment';
export const ADD_PAYMENT_TEXT = 'Add payment';
export const RAN_OUT_TEXT = ' left, nothing scheduled';
/** After the amount, while Installments wait that do not plan all that is left. */
export const UNDATED_TEXT = ` of what is left has no due date. ${RESPREAD_TEXT} plans all of it.`;
export const EDIT_TEXT = 'Edit';
/** The Loan editor address. */
export const loanEditPath = (id: LoanId): string => `${loanPath(id)}/edit`;

/** Manage loans (03 §2.5.7; plan §6): the section titles, the row tooltip and the switch's name. */
export const ACTIVE_LOANS_TEXT = 'Active loans';
export const ARCHIVED_LOANS_TEXT = 'Archived loans';
export const DELETE_LOAN_TEXT = 'Delete loan';
/** The accessible name of the "Goals" | "Loans" Manage switch (non-spec text 20). */
export const MANAGE_LIST_TEXT = 'Manage list';

/** A payment plan of set payments, and the payments of it that wait. */
export const INSTALLMENTS_TEXT = 'Installments';
