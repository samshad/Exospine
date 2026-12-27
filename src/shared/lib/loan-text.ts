import { LOAN_TEXT } from './common-texts';

/** The Mode row's fixed text on a loan row (plan §10 item 7), and the row tag's. */
export const LOAN_KIND_TEXT: Readonly<
  Record<'loan-principal' | 'loan-payment' | 'loan-forgiveness', string>
> = {
  'loan-principal': LOAN_TEXT,
  'loan-payment': 'Loan payment',
  'loan-forgiveness': 'Forgiven',
};

/** The Lent word: the Loans filter and the Summary row (kept out of the main chunk). */
export const LENT_TEXT = 'Lent';
/** The Borrowed word: the Loans filter and the Summary row. */
export const BORROWED_TEXT = 'Borrowed';
