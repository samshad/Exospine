import {
  addMonths,
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  type Account,
  type Category,
  type CategoryHelp,
  type EntryTaxState,
  sameEntryTax,
  type CategoryKind,
  formatAmount,
  formCategories,
  type Loan,
  loanCategoryKind,
  mainCategoryChoices,
  type LoanDirection,
  type LoanPlanKind,
  type LoanStartMode,
  type NumberMarks,
  type RepeatUnit,
} from '@/domain';

/** The month Term the person picked: a preset (6, 12 ...), "custom", or none. */
export type TermChoice = number | 'custom' | null;

/** What the Loan editor holds while it is open. Text fields stay text until the form is built. */
export interface LoanForm {
  readonly direction: LoanDirection;
  readonly name: string;
  readonly amountText: string;
  readonly source: string;
  readonly product: string;
  readonly startMode: LoanStartMode;
  readonly accountId: AccountId | null;
  /** `null` until the currency is known. */
  readonly currency: CurrencyCode | null;
  /** `null` until the Books have loaded. */
  readonly bookId: BookId | null;
  readonly countedCategoryId: CategoryId | null;
  /** The Category of an Account Loan's interest and fees. */
  readonly interestCategoryId: CategoryId | null;
  readonly planKind: LoanPlanKind;
  readonly termChoice: TermChoice;
  readonly customTermText: string;
  readonly countText: string;
  readonly everyText: string;
  readonly unit: RepeatUnit;
  readonly firstDueDate: CivilDate;
  /** The typed payment; only read while `paymentManual` (else the split's share shows). */
  readonly paymentText: string;
  readonly paymentManual: boolean;
  /** "You pay each time" of an Account Loan with Installments; empty for none. */
  readonly payEachText: string;
  readonly startDate: CivilDate;
  readonly targetDate: CivilDate | null;
  readonly colour: number | null;
  readonly icon: string | null;
  readonly isPinned: boolean;
  /** The Tax part as the person left it; undefined while it is as it started. */
  readonly tax?: EntryTaxState;
  /** The row the form spoke of at `pinStartRow`; undefined while it follows the row now first. */
  readonly startRowId?: string | null;
}

/** The fields that a save writes on the first Principal row. */
const ROW_PATCH = ['amountText', 'startDate', 'tax'] as const;

/** `patch` with the row it speaks of, from the first change of the amount, the date or the tax on. */
export const pinStartRow = (
  form: LoanForm,
  patch: Partial<LoanForm>,
  firstId: string | null,
): Partial<LoanForm> =>
  form.startRowId === undefined && ROW_PATCH.some((field) => field in patch)
    ? { ...patch, startRowId: firstId }
    : patch;

/** A new Loan: Lent, from an account, Flexible, started today, first payment in a month, on Overview. */
export const newLoanForm = (start: {
  currency: CurrencyCode | null;
  bookId: BookId | null;
  today: CivilDate;
}): LoanForm => ({
  direction: 'lent',
  name: '',
  amountText: '',
  source: '',
  product: '',
  startMode: 'account',
  accountId: null,
  currency: start.currency,
  bookId: start.bookId,
  countedCategoryId: null,
  interestCategoryId: null,
  planKind: 'flexible',
  termChoice: null,
  customTermText: '',
  countText: '',
  everyText: '1',
  unit: 'monthly',
  firstDueDate: addMonths(start.today, 1),
  paymentText: '',
  paymentManual: false,
  payEachText: '',
  startDate: start.today,
  targetDate: null,
  colour: null,
  icon: null,
  isPinned: true,
});

/** The form of a stored Loan; `startDate` is its first Principal row's date. */
export function formFromLoan(
  loan: Loan,
  startDate: CivilDate,
  info: CurrencyInfo,
  marks: NumberMarks,
): LoanForm {
  const fresh = newLoanForm({ currency: loan.currency, bookId: loan.bookId, today: startDate });
  return {
    ...fresh,
    direction: loan.direction,
    name: loan.name,
    amountText: formatAmount(loan.principal, info, marks),
    source: loan.source ?? '',
    product: loan.product ?? '',
    startMode: loan.startMode,
    accountId: loan.accountId,
    countedCategoryId: loan.countedCategoryId,
    interestCategoryId: loan.interestCategoryId,
    planKind: loan.planKind,
    countText: loan.installmentCount === null ? '' : String(loan.installmentCount),
    everyText: String(loan.intervalCount ?? 1),
    unit: loan.intervalUnit ?? 'monthly',
    firstDueDate: loan.firstDueDate ?? fresh.firstDueDate,
    paymentText:
      loan.monthlyPaymentIsManual && loan.monthlyPayment !== null
        ? formatAmount(loan.monthlyPayment, info, marks)
        : '',
    paymentManual: loan.monthlyPaymentIsManual,
    payEachText:
      loan.installmentPaymentAmount === null
        ? ''
        : formatAmount(loan.installmentPaymentAmount, info, marks),
    targetDate: loan.targetDate,
    colour: loan.colour,
    icon: loan.icon,
    isPinned: loan.isPinned,
  };
}

export const isLoanFormDirty = (
  { tax, ...form }: LoanForm,
  initial: LoanForm,
  startTax?: EntryTaxState,
): boolean =>
  // The pinned row is no change of its own.
  JSON.stringify({ ...form, startRowId: undefined }) !== JSON.stringify(initial) ||
  (tax !== undefined && startTax !== undefined && !sameEntryTax(tax, startTax));

const MOST_PILLS = 6;

/** The earlier values to offer under Source or Product: those that fit what is typed, but not it. */
export function suggestionPills(values: readonly string[], typed: string): string[] {
  const needle = typed.trim().toLowerCase();
  return values
    .filter((value) => value.toLowerCase() !== needle && value.toLowerCase().includes(needle))
    .slice(0, MOST_PILLS);
}

/** A read-only amount holds no unsaved text: the Account can be closed while one is typed. */
export const withLockedAmount = (form: LoanForm, locked: boolean, stored: string): LoanForm =>
  locked ? { ...form, amountText: stored } : form;

/** The same for a read-only Start date. */
export const withLockedStartDate = (
  form: LoanForm,
  locked: boolean,
  stored: CivilDate,
): LoanForm => (locked ? { ...form, startDate: stored } : form);

/**
 * The same for side, start mode and currency, which `startRowOnClosedAccount` fixes: they count as
 * in `start`, the form as it opened, with what a change of them cleared or picked. Gives `form`
 * itself when there is nothing to put back.
 */
export function withLockedStart(form: LoanForm, locked: boolean, start: LoanForm): LoanForm {
  const sideTyped = form.direction !== start.direction;
  const modeTyped = form.startMode !== start.startMode;
  const currencyTyped = form.currency !== start.currency;
  if (!locked || (!sideTyped && !modeTyped && !currencyTyped)) return form;
  const cleared = sideTyped || modeTyped;
  return {
    ...form,
    direction: start.direction,
    startMode: start.startMode,
    currency: start.currency,
    accountId: modeTyped || currencyTyped ? start.accountId : form.accountId,
    countedCategoryId: cleared ? start.countedCategoryId : form.countedCategoryId,
    interestCategoryId: cleared ? start.interestCategoryId : form.interestCategoryId,
    payEachText: cleared ? start.payEachText : form.payEachText,
  };
}

/** The distinct, non-empty values of one text field over the Loans, for the suggestion pills. */
export function earlierValues(loans: readonly Loan[], field: 'source' | 'product'): string[] {
  return [...new Set(loans.map((loan) => loan[field]).filter((v): v is string => v !== null))];
}

/** The Category kind a No-account Loan's payments count under, and whether one can be picked. */
export interface CountedChoice {
  readonly kind: CategoryKind;
  readonly hasCategory: boolean;
}

/** The Categories of `start`, the form as it opened: they stay on offer while it is open. */
export const openedCategoryIds = (start: LoanForm): readonly (CategoryId | null)[] => [
  start.countedCategoryId,
  start.interestCategoryId,
];

/** The Categories the Loan editor offers; `start` is the form as it opened. */
export const loanFormCategories = (
  categories: readonly Category[],
  help: CategoryHelp,
  form: LoanForm,
  start: LoanForm,
): Category[] =>
  formCategories(categories, help, [
    form.countedCategoryId,
    form.interestCategoryId,
    ...openedCategoryIds(start),
  ]);

export function countedChoice(form: LoanForm, categories: readonly Category[]): CountedChoice {
  const kind = loanCategoryKind(form, 'payment');
  return {
    kind,
    hasCategory: mainCategoryChoices(categories, kind, form.countedCategoryId).length > 0,
  };
}

/** A Flexible Loan has no amount paid each time; its interest Category stays. */
export const planKindPatch = (planKind: LoanPlanKind): Partial<LoanForm> =>
  planKind === 'flexible' ? { planKind, payEachText: '' } : { planKind };

/** Picking an Account sets the Loan's currency to that Account's. */
export function accountPatch(
  open: readonly Account[],
  accountId: AccountId | null,
): Partial<LoanForm> {
  const currency = open.find((account) => account.id === accountId)?.currency;
  return currency === undefined ? { accountId } : { accountId, currency };
}

/**
 * Back to "from an account": the Loan takes that Account's currency again. Without an account it has
 * no interest Category and no amount paid each time.
 */
export function startModePatch(
  accounts: readonly Account[],
  form: LoanForm,
  startMode: LoanStartMode,
): Partial<LoanForm> {
  if (startMode === 'none') return { startMode, interestCategoryId: null, payEachText: '' };
  const account = accounts.find((one) => one.id === form.accountId);
  return account === undefined ? { startMode } : { startMode, currency: account.currency };
}
