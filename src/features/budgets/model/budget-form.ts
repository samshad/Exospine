import {
  type AccountId,
  type BookId,
  type Budget,
  type BudgetContext,
  type BudgetId,
  type BudgetKind,
  type BudgetProblem,
  type CategoryId,
  type CategoryKind,
  type CivilDate,
  type CurrencyInfo,
  evaluateAmountExpression,
  formatAmount,
  namedAmountErrors,
  type NumberMarks,
  startOfMonth,
  presetOf,
  type RepeatUnit,
  type SchedulePreset,
  scheduleOfPreset,
  type TouchedField,
  validateBudget,
} from '@/domain';
import { sameMembers } from '@/shared/lib/list-sets';
import { END_BEFORE_START_TEXT } from '@/shared/lib/repeat-texts';

import {
  type CountOptions,
  pickedCategories,
  type ScopeMode,
  scopeLists,
  scopeModeOf,
} from './budget-scope';
import { END_DATE_REQUIRED_TEXT } from './budget-text';

/** What the Budget editor holds while it is open. */
export interface BudgetForm extends CountOptions {
  readonly name: string;
  readonly amountText: string;
  readonly side: CategoryKind;
  readonly bookId: BookId;
  readonly currency: Budget['currency'];
  readonly preset: SchedulePreset;
  /** The "Every" number and unit of Custom repeat. */
  readonly repeatText: string;
  readonly repeatUnit: RepeatUnit;
  readonly startDate: CivilDate;
  readonly endDate: CivilDate | null;
  readonly kind: BudgetKind;
  readonly scopeMode: ScopeMode;
  /** The picked Categories: counted with "Only selected", left out with "All except". */
  readonly categoryIds: readonly CategoryId[];
  readonly accountIds: readonly AccountId[];
  readonly colour: number | null;
  readonly isPinned: boolean;
}

/** The text under each field with a problem (03 §2.5.4); the schedule's goes under the title. */
export interface BudgetFormErrors {
  name?: string;
  amount?: string;
  schedule?: string;
  /** Under the Ends field. */
  endDate?: string;
}

const NAME_ERROR = 'Enter a budget name';
const REPEAT_ERROR = 'Repeat length is out of range';

/** A new Budget starts on the first of the month, monthly, as an Expense (the common first Budget). */
export function newForm(start: {
  today: CivilDate;
  bookId: BookId;
  currency: Budget['currency'];
}): BudgetForm {
  return {
    name: '',
    amountText: '',
    side: 'expense',
    bookId: start.bookId,
    currency: start.currency,
    preset: 'monthly',
    repeatText: '1',
    repeatUnit: 'daily',
    startDate: startOfMonth(start.today),
    endDate: null,
    kind: 'automatic',
    scopeMode: 'all',
    categoryIds: [],
    accountIds: [],
    countGoalDeposits: false,
    countLoanEntries: false,
    countBalanceCorrections: false,
    colour: null,
    isPinned: true,
  };
}

export function formFromBudget(
  budget: Budget,
  currency: CurrencyInfo,
  marks: NumberMarks,
): BudgetForm {
  const preset = presetOf(budget);
  const custom = preset === 'custom-repeat' && budget.periodUnit !== 'custom';
  return {
    name: budget.name,
    amountText: formatAmount(budget.amount, currency, marks),
    side: budget.side,
    bookId: budget.bookId,
    currency: budget.currency,
    preset,
    repeatText: custom ? String(budget.periodLength) : '1',
    repeatUnit: custom ? budget.periodUnit : 'daily',
    startDate: budget.startDate,
    endDate: budget.endDate,
    kind: budget.kind,
    scopeMode: scopeModeOf(budget),
    categoryIds: pickedCategories(budget),
    accountIds: budget.accountIds,
    countGoalDeposits: budget.countGoalDeposits,
    countLoanEntries: budget.countLoanEntries,
    countBalanceCorrections: budget.countBalanceCorrections,
    colour: budget.colour,
    isPinned: budget.isPinned,
  };
}

/** A pick list is the same list however it was ordered. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return sameMembers(a, b);
  }
  return a === b;
}

export function isFormDirty(form: BudgetForm, initial: BudgetForm): boolean {
  return (Object.keys(form) as (keyof BudgetForm)[]).some(
    (key) => !sameValue(form[key], initial[key]),
  );
}

/** A pill pick: One-time dates needs an end, Ongoing has none. */
export function presetPatch(form: BudgetForm, preset: SchedulePreset): Partial<BudgetForm> {
  if (preset === 'ongoing') return { preset, endDate: null };
  if (preset === 'one-time' && form.endDate === null) return { preset, endDate: form.startDate };
  return { preset };
}

/** The "Every" number; anything that is not a whole number from 1 reads as 0 (out of range). */
function repeatLength(text: string): number {
  const trimmed = text.trim();
  return /^\d{1,9}$/.test(trimmed) ? Number(trimmed) : 0;
}

export interface BudgetBuildContext extends BudgetContext {
  readonly stored: Budget | null;
  readonly newId: BudgetId;
  /** `null` while the currency is unknown (the amount then reads as 0). */
  readonly info: CurrencyInfo | null;
  readonly marks: NumberMarks;
}

export interface BuiltBudget {
  readonly budget: Budget;
  readonly problems: readonly BudgetProblem[];
}

/**
 * The Budget the form describes and every problem `validateBudget` finds in it. A saved Budget keeps
 * what the editor does not show; a new one starts Automatic, fixed, pinned and with the switches off.
 */
export function buildBudget(form: BudgetForm, ctx: BudgetBuildContext): BuiltBudget {
  const amount =
    ctx.info === null ? null : evaluateAmountExpression(form.amountText, ctx.info, ctx.marks);
  const schedule = scheduleOfPreset(form.preset, {
    unit: form.repeatUnit,
    length: repeatLength(form.repeatText),
  });
  const base: Budget = ctx.stored ?? {
    id: ctx.newId,
    name: '',
    currency: form.currency,
    bookId: form.bookId,
    kind: 'automatic',
    side: form.side,
    amount: 0 as Budget['amount'],
    limitMode: 'fixed',
    ...schedule,
    startDate: form.startDate,
    endDate: null,
    accountIds: [],
    includedCategoryIds: [],
    excludedCategoryIds: [],
    countBalanceCorrections: false,
    countLoanEntries: false,
    countGoalDeposits: false,
    colour: null,
    isPinned: true,
    isArchived: false,
    sortOrder: 0,
  };
  const budget: Budget = {
    ...base,
    name: form.name.trim(),
    amount: amount?.ok === true ? amount.value.amount : (0 as Budget['amount']),
    side: form.side,
    bookId: form.bookId,
    ...schedule,
    startDate: form.startDate,
    endDate: form.preset === 'ongoing' ? null : form.endDate,
    currency: form.currency,
    kind: form.kind,
    // A Manual Budget counts only the Entries put on it, so no Category rule applies to it.
    ...scopeLists(form.kind === 'manual' ? 'all' : form.scopeMode, form.categoryIds),
    accountIds: form.accountIds,
    countGoalDeposits: form.countGoalDeposits,
    countLoanEntries: form.countLoanEntries,
    countBalanceCorrections: form.countBalanceCorrections,
    colour: form.colour,
    isPinned: form.isPinned,
  };
  const goneCategoriesPass = ctx.stored !== null;
  return { budget, problems: validateBudget(budget, { ...ctx, goneCategoriesPass }) };
}

/** The texts to show for `problems`; name and amount wait for `touched`, the schedule shows at once. */
export function formErrors(
  problems: readonly BudgetProblem[],
  touched: ReadonlySet<TouchedField>,
  endMissing = false,
): BudgetFormErrors {
  const errors: BudgetFormErrors = namedAmountErrors(problems, touched, NAME_ERROR);
  if (endMissing) errors.endDate = END_DATE_REQUIRED_TEXT;
  if (problems.includes('repeat-length-out-of-range')) errors.schedule = REPEAT_ERROR;
  else if (problems.includes('end-before-start')) errors.schedule = END_BEFORE_START_TEXT;
  return errors;
}
