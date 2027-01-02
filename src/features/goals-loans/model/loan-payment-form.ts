import {
  type Account,
  type AccountId,
  type Category,
  type CategoryHelp,
  type CategoryId,
  type CivilDate,
  type CurrencyInfo,
  evaluateAmountExpression,
  type FormattingSettings,
  type Loan,
  type MoreRefusal,
  type NumberMarks,
  openAccountsIn,
  paymentAccountRefused,
  type PaymentRefusal,
  planMore,
  planPayment,
  type TotalAmount,
} from '@/domain';
import type { EditorSessionControls } from '@/shared/hooks/use-editor-session';
import type { KeptState } from '@/shared/lib/kept-state';
import type { LoadStatus } from '@/shared/lib/load-status';

import { type LoanInterestView, loanInterestView } from '@/domain/loans/loan-interest-form';
import { leftText, refusalText } from '@/domain/loans/loan-pay-text';

import type { LoanActionMode, LoanActionWords } from './loan-action-text';

/**
 * What both Loan amount dialogs hold: the typed amount, the date and the Account (null: No
 * account). A payment also holds its interest and the Category chosen for it.
 */
export interface LoanActionForm {
  readonly amountText: string;
  readonly interestText: string;
  readonly interestCategoryId: CategoryId | null;
  readonly date: CivilDate;
  readonly accountId: AccountId | null;
}

/** The Loan's own Account when it is open, else No account; the date opens on `openedOn`. */
export function newLoanActionForm(
  loan: Pick<Loan, 'accountId' | 'currency'>,
  accounts: readonly Account[],
  openedOn: CivilDate,
  interestText: string,
): LoanActionForm {
  const open = openAccountsIn(loan.currency, accounts, null);
  return {
    amountText: '',
    interestText,
    interestCategoryId: null,
    date: openedOn,
    accountId: open.some((account) => account.id === loan.accountId) ? loan.accountId : null,
  };
}

export interface LoanActionContext {
  readonly mode: LoanActionMode;
  readonly loan: Loan;
  readonly started: TotalAmount;
  readonly remaining: TotalAmount;
  readonly accounts: readonly Account[];
  /** Those the form offers (`formCategories`). Empty for Lend more and Borrow more. */
  readonly categories: readonly Category[];
  readonly info: CurrencyInfo;
  readonly marks: NumberMarks;
  readonly settings: FormattingSettings;
  readonly today: CivilDate;
  /** The Loan's Start date; no row is dated before it. */
  readonly startDate: CivilDate | null;
}

/** What the dialog shows and whether the submit button is on. */
export interface LoanActionView {
  /** Open Accounts in the Loan's currency. */
  readonly offered: readonly Account[];
  /** The chosen Account (null: No account); kept even once it closes, so it is never swapped silently. */
  readonly accountId: AccountId | null;
  /** The typed amount in Minor Units; null while it is empty or not an amount above zero. */
  readonly amount: number | null;
  /** The interest field of a payment; null for Lend more and Borrow more. */
  readonly interest: LoanInterestView | null;
  /** The line under the amount; the empty-amount text shows only once the field was left. */
  readonly amountError: string | null;
  readonly dateError: string | null;
  /** The chosen Account is no longer open in the Loan's currency. */
  readonly accountError: string | null;
  readonly canSave: boolean;
}

/** The domain rule's refusal of what the form holds, before any write (02 §4.8.7, §4.8.8). */
function refusalOf(
  form: LoanActionForm,
  ctx: LoanActionContext,
  amount: number,
  interest: LoanInterestView | null,
): PaymentRefusal | MoreRefusal | null {
  const { loan, accounts, today } = ctx;
  const { date, accountId } = form;
  const plan =
    ctx.mode === 'pay'
      ? planPayment({
          loan,
          remaining: ctx.remaining,
          amount,
          interest: interest?.interest ?? 0,
          interestCategoryId: form.interestCategoryId,
          date,
          today,
          accountId,
          accounts,
          waiting: [],
          startDate: ctx.startDate,
        })
      : planMore({
          loan,
          started: ctx.started,
          amount,
          date,
          accountId,
          accounts,
          startDate: ctx.startDate,
        });
  return plan.ok ? null : plan.error;
}

/**
 * Refusals with no line: an amount that is not above zero has its own empty-field text, the
 * interest field says what is wrong with the interest and its Category, and the dialog is not
 * offered on an archived or Installments Loan.
 */
const QUIET: ReadonlySet<string> = new Set([
  'amount',
  'archived',
  'not-flexible',
  'interest',
  'interest-category-required',
]);

/** Works out the view from the form and what is loaded (03 §2.5.9); the domain plan decides. */
export function loanActionView(
  form: LoanActionForm,
  ctx: LoanActionContext,
  words: LoanActionWords,
  touched: boolean,
): LoanActionView {
  const empty = form.amountText.trim() === '';
  const parsed = evaluateAmountExpression(form.amountText, ctx.info, ctx.marks);
  const amount = parsed.ok ? parsed.value.amount : null;
  const interest =
    ctx.mode === 'pay'
      ? loanInterestView({
          loan: ctx.loan,
          atMost: ctx.remaining,
          amount,
          interestText: form.interestText,
          chosenId: form.interestCategoryId,
          left: touched,
          categories: ctx.categories,
          info: ctx.info,
          marks: ctx.marks,
          settings: ctx.settings,
        })
      : null;
  const refusal = refusalOf(form, ctx, amount ?? 0, interest);
  const left = leftText(ctx.remaining, ctx.info, ctx.settings);
  // Beside an interest field, too much for the Loan is the field's question, not a refusal's line.
  const quiet =
    refusal === null ||
    QUIET.has(refusal) ||
    (refusal === 'above-remaining' && interest?.shown === true);
  const text = quiet ? null : refusalText(words, refusal, left);
  // The Account line shows whatever else is refused: a closed choice is never swapped for none.
  const accountRefused = paymentAccountRefused(ctx.loan, form.accountId, ctx.accounts);
  return {
    offered: openAccountsIn(ctx.loan.currency, ctx.accounts, null),
    accountId: form.accountId,
    amount,
    interest,
    // The question stands whatever else is refused: its button is below it.
    amountError:
      interest?.question?.text ??
      (refusal === 'future-date' || refusal === 'before-start' || refusal === 'account'
        ? null
        : (text ?? (refusal === 'amount' && empty && touched ? words.emptyAmount : null))),
    dateError: refusal === 'future-date' || refusal === 'before-start' ? text : null,
    accountError: accountRefused ? refusalText(words, 'account', left) : null,
    canSave: amount !== null && refusal === null && interest?.blocked !== true,
  };
}

/** What a Loan amount container hands its dialog. */
export interface LoanActionData extends KeptState {
  readonly status: LoadStatus;
  readonly words: LoanActionWords;
  readonly info: CurrencyInfo;
  readonly today: CivilDate;
  readonly form: LoanActionForm;
  /** What the interest Category is chosen from; empty for Lend more and Borrow more. */
  readonly categories: readonly Category[];
  readonly help: CategoryHelp;
  /** Null until everything it is worked out from has loaded. */
  readonly view: LoanActionView | null;
  readonly saving: boolean;
  /** Save is off: this action of this Loan, pressed here or in a dialog closed since, is not settled. */
  readonly held: boolean;
  /** A refusal or failed save, shown under the amount. */
  readonly saveError: string | null;
  readonly cancel: () => void;
  /** Never opens: the dialog has no Discard prompt (nothing typed is worth one). */
  readonly discard: EditorSessionControls['discard'];
  readonly change: (patch: Partial<LoanActionForm>) => void;
  /** The amount or the interest field was left. */
  readonly touch: () => void;
  readonly save: () => void;
}
