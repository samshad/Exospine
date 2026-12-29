import {
  ACCOUNT_PLACEHOLDER,
  directionFor,
  type Entry,
  type EntryProblem,
  type LoanRowProblem,
  err,
  isLoanKind,
  newStandardEntry,
  ok,
  parseCategoryId,
  type Result,
  validateLoanRow,
} from '@/domain';

import type { EntryBuildContext, EntryForm, FormErrors } from './entry-form';
import { problemErrors, validationContext, problemMessage, readFormAmount } from './entry-messages';

/** Stands in for the Category of a new Entry until the Loan section's patch sets it (a Loan Payment on an Account has none). */
const NO_CATEGORY_YET = parseCategoryId('none');

/** A problem only a Loan row has (a broken link, a side the row cannot carry): no field of its own here. */
const isLoanOnly = (problem: LoanRowProblem): problem is Exclude<LoanRowProblem, EntryProblem> =>
  problem === 'not-loan-row' ||
  problem === 'account-not-allowed' ||
  problem === 'category-not-allowed' ||
  problem === 'link-not-allowed' ||
  problem === 'interest-invalid';

/**
 * Builds a loan row from the form: a saved Loan Payment or Forgiveness keeps its Account (none
 * stays none), its Category and its Book; a new link is a posted payment. The sections' patch is
 * laid on it and `validateLoanRow` checks it (02 §4.8, ADR 0036), as `validateStandardEntry`
 * checks a Standard Entry.
 */
export function buildLoanRowFromForm(
  form: EntryForm,
  ctx: EntryBuildContext,
  patch: Partial<Entry>,
): Result<Entry, FormErrors> {
  const errors: FormErrors = {};
  const { stored } = ctx;
  const saved = stored && isLoanKind(stored.kind) ? stored : null;
  const accountId = saved?.accountId === null ? null : form.accountId;
  const account = ctx.accounts.find((a) => a.id === accountId);
  const currency = account ? ctx.currencyOf(account) : ctx.fallbackCurrency;
  const amount = readFormAmount(form.amountText, currency, ctx.marks);
  if (!amount.ok) errors.amount = amount.error;
  if (accountId !== null && !account) errors.account = ACCOUNT_PLACEHOLDER;
  if (!amount.ok || errors.account !== undefined) return err(errors);
  const edits = {
    amount: amount.value,
    occurredOn: form.occurredOn,
    title: form.title.trim(),
    timeOfDay: form.timeOfDay,
    updatedAt: ctx.now,
  };
  let base: Entry;
  if (saved !== null) {
    base = { ...saved, ...edits, accountId };
  } else if (account && NO_CATEGORY_YET.ok) {
    base = {
      ...newStandardEntry({
        id: ctx.id,
        account,
        categoryId: NO_CATEGORY_YET.value,
        direction: directionFor(form.mode, form.isRefund),
        amount: edits.amount,
        occurredOn: edits.occurredOn,
        title: edits.title,
        note: '',
        bookId: form.bookId,
        now: ctx.now,
      }),
      timeOfDay: edits.timeOfDay,
    };
  } else {
    return err({ account: ACCOUNT_PLACEHOLDER });
  }
  const row = { ...base, ...patch };
  const loan = ctx.loans?.find((one) => one.id === row.loanId);
  // With no Loan found, interest or no Category tells that the Loan went into an Account.
  const byRow = row.loanInterestAmount !== null || row.categoryId === null ? 'account' : 'none';
  const checked = validateLoanRow(row, {
    ...validationContext(ctx),
    loanStartMode: loan?.startMode ?? byRow,
    interestCategoryId: loan?.interestCategoryId,
  });
  if (checked.ok) return ok(checked.value);
  return err(
    problemErrors(
      checked.error,
      (problem) => (isLoanOnly(problem) ? null : problemMessage(problem)),
      errors,
    ),
  );
}
