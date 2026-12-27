import {
  type Account,
  type Book,
  type Category,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  clampedMinorUnits,
  editedInstallments,
  editedRemaining,
  editInstallmentCount,
  evaluateAmountExpression,
  formatAmount,
  formatMoneyDisplay,
  type FormattingSettings,
  type Installment,
  isEvenSplit,
  isTooLarge,
  type Loan,
  loanFloor,
  type LoanId,
  loanMonthlyPayment,
  loanStartLocked,
  type LoanSums,
  type MinorUnits,
  type NumberMarks,
  type RunningSum,
  storedPlanOf,
  TOO_LARGE,
  type TouchedField,
  validateLoan,
  type WaitingInstallment,
} from '@/domain';
import type { EditorSessionControls } from '@/shared/hooks/use-editor-session';
import type { LoadStatus } from '@/shared/lib/load-status';

import {
  customTermMonths,
  installmentPreview,
  parseWhole,
  planInstallments,
  shownForm,
} from './installment-form';
import type { LoanArchiveData } from './loan-archive-form';
import type { LoanDeleteData } from './loan-delete-text';
import type { LoanTaxData } from './loan-tax';
import type { CountedChoice, LoanForm } from './loan-form';
import { type LoanFormProblem, startAfterText } from './loan-errors';
import { AMOUNT_BELOW_SETTLED_TEXT, amountAtLeastText, eachInstallmentHint } from './loan-messages';

export {
  type ErrorSlot,
  type LoanFormErrors,
  type LoanFormProblem,
  loanFormErrors,
  slotOf,
} from './loan-errors';
import type { LoanFormErrors } from './loan-errors';

export interface LoanBuildContext {
  readonly stored: Loan | null;
  readonly newId: LoanId;
  readonly info: CurrencyInfo | null;
  readonly marks: NumberMarks;
  readonly settings: FormattingSettings;
  /** The Accounts and Books the Loan's Account and Book are checked against. */
  readonly accounts: readonly Account[];
  readonly books: readonly Book[];
  /** The saved Loan's sums and payments made; null for a new Loan. */
  readonly sums?: LoanSums | null;
  /** The saved Loan's Start date; null for a new Loan, or one with no Principal row. */
  readonly storedStartOn?: CivilDate | null;
  /** See `StoredPlan.moreOn`. */
  readonly storedMoreOn?: CivilDate | null;
  /** The saved Loan's waiting Installments, as a save reads them: the preview starts at the soonest. */
  readonly waiting?: readonly WaitingInstallment[];
}

export interface BuiltLoan {
  /** The form as shown: the Term's count and the split's payment filled in. */
  readonly form: LoanForm;
  /** The Loan the form describes; null while the currency is unknown. */
  readonly loan: Loan | null;
  /** The Start date: the first Principal row's date. */
  readonly startOn: CivilDate;
  /** The text for an amount under `loanFloor`; null when any amount above zero is enough. */
  readonly floorText: string | null;
  /** The text for a Start date after `storedMoreOn`; null when there is no such row. */
  readonly moreText: string | null;
  readonly problems: readonly LoanFormProblem[];
  /** The Installment preview line; null for a Flexible plan or one that cannot split. */
  readonly preview: string | null;
  /** The line under the payment field when the typed value differs from the even share; else null. */
  readonly paymentHint: string | null;
}

/**
 * The text for an amount under the floor. With money lent or borrowed later, what was paid or
 * forgiven is not the floor, so the text names the floor itself.
 */
function amountFloorText(
  sums: LoanSums | null | undefined,
  floor: RunningSum,
  info: CurrencyInfo,
  settings: FormattingSettings,
): string | null {
  if (!sums || floor === TOO_LARGE || floor <= 0n) return null;
  const more = !isTooLarge(sums.started) && sums.started > sums.loan.principal;
  if (!more) return AMOUNT_BELOW_SETTLED_TEXT;
  return amountAtLeastText(formatMoneyDisplay(clampedMinorUnits(floor), info, { settings }));
}

/**
 * A saved open Loan: a payment that was not typed is the first of the rows the preview shows, and
 * empty when there are none. An archived Loan keeps the form as `shownForm` filled it.
 */
function withPlanPayment(
  form: LoanForm,
  plan: readonly Installment[] | null,
  ctx: LoanBuildContext,
  info: CurrencyInfo,
): LoanForm {
  const { sums, marks } = ctx;
  if (!sums || sums.loan.isArchived || form.planKind !== 'installments' || form.paymentManual) {
    return form;
  }
  const first = plan?.[0];
  return { ...form, paymentText: first ? formatAmount(first.amount, info, marks) : '' };
}

/** The Loan the form describes, every problem found in it and the Installment preview. */
export function buildLoan(rawForm: LoanForm, ctx: LoanBuildContext): BuiltLoan {
  const { info, marks, settings, stored } = ctx;
  const startOn = rawForm.startDate;
  const bookId = rawForm.bookId ?? stored?.bookId ?? null;
  if (rawForm.currency === null || info === null || bookId === null) {
    return {
      form: rawForm,
      loan: null,
      startOn,
      floorText: null,
      moreText: null,
      problems: ['currency-invalid'],
      preview: null,
      paymentHint: null,
    };
  }
  const amount = evaluateAmountExpression(rawForm.amountText, info, marks);
  const principal = amount.ok ? amount.value.amount : (0 as MinorUnits);
  const floor = ctx.sums ? loanFloor(ctx.sums) : 0n;
  // What is left counts lend or borrow more rows (Started), as a save does.
  const left = ctx.sums ? editedRemaining(ctx.sums, principal) : principal;
  const remaining = clampedMinorUnits(left);
  const storedPlan = ctx.sums
    ? storedPlanOf(ctx.sums, ctx.storedStartOn ?? null, ctx.waiting?.length ?? 0, ctx.storedMoreOn)
    : undefined;
  const form = shownForm(rawForm, remaining, info, marks, (installmentCount) =>
    storedPlan === undefined
      ? installmentCount
      : editInstallmentCount(
          storedPlan,
          { planKind: rawForm.planKind, installmentCount },
          BigInt(remaining),
        ),
  );
  const installments = form.planKind === 'installments';
  const count = parseWhole(form.countText);
  const every = parseWhole(form.everyText);
  const payment = evaluateAmountExpression(form.paymentText, info, marks);
  const manualOk = payment.ok && payment.value.amount > 0;
  const draft: Loan = {
    id: stored?.id ?? ctx.newId,
    name: form.name.trim(),
    direction: form.direction,
    principal,
    currency: rawForm.currency,
    bookId,
    startMode: form.startMode,
    accountId: form.startMode === 'account' ? form.accountId : null,
    planKind: form.planKind,
    installmentCount: installments ? count : null,
    intervalCount: installments ? every : null,
    intervalUnit: installments ? form.unit : null,
    firstDueDate: installments ? form.firstDueDate : null,
    monthlyPayment: form.paymentManual && manualOk ? payment.value.amount : null,
    monthlyPaymentIsManual: installments && form.paymentManual,
    countedCategoryId: form.startMode === 'none' ? form.countedCategoryId : null,
    source: form.source.trim() === '' ? null : form.source.trim(),
    product: form.product.trim() === '' ? null : form.product.trim(),
    note: stored?.note ?? null,
    targetDate: form.planKind === 'flexible' ? form.targetDate : null,
    colour: form.colour,
    icon: form.icon,
    emoji: stored?.emoji ?? null,
    archivedInstallmentCount: stored?.archivedInstallmentCount ?? null,
    isPinned: form.isPinned,
    isArchived: stored?.isArchived ?? false,
    sortOrder: stored?.sortOrder ?? 0,
  };
  // A saved Loan's count means total payments: the preview and the share cover only those still waiting.
  // An open Loan's plan with no interval typed is not complete, so it has no split to show.
  const plan =
    !installments || (every === null && !draft.isArchived)
      ? null
      : ctx.sums
        ? editedInstallments(ctx.sums, draft, ctx.waiting ?? [])
        : planInstallments(form, remaining);
  const share = plan?.[0]?.amount ?? null;
  const loan: Loan = { ...draft, monthlyPayment: loanMonthlyPayment(draft, plan) };
  const problems: LoanFormProblem[] = validateLoan(loan, {
    startDate: form.startDate,
    floor,
    termMonths: customTermMonths(form),
    accounts: ctx.accounts,
    books: ctx.books,
    storedAccountId: stored?.accountId ?? null,
    storedBookId: stored?.bookId ?? null,
    stored: storedPlan,
  });
  if (installments && every === null) problems.push('every-invalid');
  if (installments && form.paymentManual && !manualOk) problems.push('payment-invalid');
  // A typed payment is only a suggestion: the split follows the count, so say what each one is.
  const paymentHint =
    share !== null &&
    isEvenSplit(plan ?? []) &&
    form.paymentManual &&
    manualOk &&
    payment.value.amount !== share
      ? eachInstallmentHint(formatMoneyDisplay(share, info, { settings }))
      : null;
  return {
    form: withPlanPayment(form, plan, ctx, info),
    loan,
    startOn,
    floorText: amountFloorText(ctx.sums, floor, info, settings),
    moreText: startAfterText(ctx.storedMoreOn, rawForm.direction),
    problems,
    preview: installmentPreview(plan, info, settings),
    paymentHint,
  };
}

/** Which fields a saved Loan fixes (story 72). */
export interface LoanLocks {
  /** Direction, where the money started, the account and the currency: the Loan has money (any row besides the first Principal). */
  readonly start: boolean;
  /** "Loan amount" is read-only: a saved Loan that was put into an account. */
  readonly amount: boolean;
  /** "First due date" is read-only: a saved Installments plan that has payments. */
  readonly firstDue: boolean;
}

export const loanLocks = (
  stored: Loan | null,
  hasPayments: boolean,
  hasMoney = false,
): LoanLocks => ({
  start: stored !== null && loanStartLocked({ payments: hasPayments, otherMoney: hasMoney }),
  amount: stored !== null && stored.startMode === 'account',
  firstDue: stored !== null && stored.planKind === 'installments' && hasPayments,
});

/** What the Loan editor View draws and calls; the hook fills it in. */
export interface LoanEditorData extends EditorSessionControls {
  readonly status: LoadStatus;
  readonly title: string;
  readonly loadFailed: boolean;
  /** The form as shown (see `BuiltLoan.form`). */
  readonly form: LoanForm;
  readonly errors: LoanFormErrors;
  /** `null` until the currency is known. */
  readonly currency: CurrencyInfo | null;
  readonly currencies: readonly CurrencyCode[];
  /** Accounts in every currency; the picker offers the open ones and sets the currency it picks. */
  readonly accounts: readonly Account[];
  readonly books: readonly Book[];
  readonly categories: readonly Category[];
  /** The Category kind a No-account Loan's payments count under, and whether one can be picked. */
  readonly counted: CountedChoice;
  /** Earlier values, for the suggestion pills under Source and Product. */
  readonly suggestions: { readonly source: readonly string[]; readonly product: readonly string[] };
  readonly today: CivilDate;
  readonly locks: LoanLocks;
  /** A saved Loan: the note that past payments stay shows with its plan. */
  readonly editing: boolean;
  /** The Installment preview line, or null. */
  readonly preview: string | null;
  /** "Each installment is ..." under the payment field, or null (text 37). */
  readonly paymentHint: string | null;
  readonly invalid: boolean;
  /** The Tax part; absent where no form draws it. */
  readonly tax?: LoanTaxData;
  /** Archive, Restore and Delete of the saved Loan (F7); the buttons show only while editing. */
  readonly archive: LoanArchiveData;
  readonly remove: LoanDeleteData;
  readonly dirty: boolean;
  readonly change: (patch: Partial<LoanForm>) => void;
  readonly touch: (field: TouchedField) => void;
  readonly save: () => void;
}
