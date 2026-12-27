import {
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  type Goal,
  type GoalId,
  type GoalPace,
  type GoalProblem,
  evaluateAmountExpression,
  formatAmount,
  type MinorUnits,
  namedAmountErrors,
  type NumberMarks,
  type TouchedField,
  validateGoal,
} from '@/domain';
import type { EditorSessionControls } from '@/shared/hooks/use-editor-session';
import type { KeptState } from '@/shared/lib/kept-state';
import type { LoadStatus } from '@/shared/lib/load-status';

import {
  CURRENCY_LOCKED_TEXT,
  DATE_IN_PAST_TEXT,
  GOAL_NAME_ERROR,
  PACE_PASSED_TEXT,
  PACE_REACHED_TEXT,
  paceText,
} from './goal-text';

/** What the Goal editor holds while it is open. A currency of `null` is the one not loaded yet. */
export interface GoalForm {
  readonly name: string;
  readonly targetText: string;
  readonly currency: CurrencyCode | null;
  readonly targetDate: CivilDate | null;
  readonly icon: string | null;
  readonly colour: number | null;
  readonly isPinned: boolean;
}

/** The text under each field with a problem (03 §2.5.14). */
export interface GoalFormErrors {
  name?: string;
  amount?: string;
  currency?: string;
  date?: string;
}

/** A new Goal: no name or target, the Main Currency, no date, shown on Overview (02 §2.8). */
export const newGoalForm = (currency: CurrencyCode | null): GoalForm => ({
  name: '',
  targetText: '',
  currency,
  targetDate: null,
  icon: null,
  colour: null,
  isPinned: true,
});

export function formFromGoal(goal: Goal, info: CurrencyInfo, marks: NumberMarks): GoalForm {
  return {
    name: goal.name,
    targetText: formatAmount(goal.targetAmount, info, marks),
    currency: goal.currency,
    targetDate: goal.targetDate,
    icon: goal.icon,
    colour: goal.colour,
    isPinned: goal.isPinned,
  };
}

export const isGoalFormDirty = (form: GoalForm, initial: GoalForm): boolean =>
  (Object.keys(form) as (keyof GoalForm)[]).some((key) => form[key] !== initial[key]);

export interface GoalBuildContext {
  readonly stored: Goal | null;
  readonly newId: GoalId;
  readonly today: CivilDate;
  /** The Contributions the stored Goal has (it locks the currency). */
  readonly contributions: number;
  readonly info: CurrencyInfo | null;
  readonly marks: NumberMarks;
}

/** The Goal the form describes (null while the currency is unknown) and every problem found in it. */
export function buildGoal(
  form: GoalForm,
  ctx: GoalBuildContext,
): { goal: Goal | null; problems: readonly GoalProblem[] } {
  const { info, stored } = ctx;
  if (form.currency === null || info === null) {
    return { goal: null, problems: ['currency-invalid'] };
  }
  const amount = evaluateAmountExpression(form.targetText, info, ctx.marks);
  const goal: Goal = {
    id: stored?.id ?? ctx.newId,
    name: form.name.trim(),
    currency: form.currency,
    targetAmount: amount.ok ? amount.value.amount : (0 as MinorUnits),
    targetDate: form.targetDate,
    colour: form.colour,
    icon: form.icon,
    emoji: stored?.emoji ?? null,
    isPinned: form.isPinned,
    isArchived: stored?.isArchived ?? false,
    sortOrder: stored?.sortOrder ?? 0,
  };
  return { goal, problems: validateGoal(goal, ctx) };
}

/** The texts to show for `problems`; name and amount wait for `touched`, the others show at once. */
export function goalFormErrors(
  problems: readonly GoalProblem[],
  touched: ReadonlySet<TouchedField>,
): GoalFormErrors {
  const errors: GoalFormErrors = namedAmountErrors(problems, touched, GOAL_NAME_ERROR);
  if (problems.includes('currency-locked')) errors.currency = CURRENCY_LOCKED_TEXT;
  if (problems.includes('date-in-past')) errors.date = DATE_IN_PAST_TEXT;
  return errors;
}

/** The pace line under the date: the amount and months, or why there is none (stories 20, 21). */
export function paceHint(pace: GoalPace, amountText: (minor: MinorUnits) => string): string | null {
  switch (pace.kind) {
    case 'pace':
      return paceText(amountText(pace.perMonth), pace.months);
    case 'passed':
      return PACE_PASSED_TEXT;
    case 'reached':
      return PACE_REACHED_TEXT;
    case 'none':
      return null;
  }
}

/** What the Goal editor View draws and calls; the hook fills it in. */
export interface GoalEditorData extends EditorSessionControls {
  /** Given while the editor waits for a kept save. */
  readonly keptSave?: KeptState;
  readonly title: string;
  readonly loadFailed: boolean;
  readonly status: LoadStatus;
  readonly form: GoalForm;
  readonly errors: GoalFormErrors;
  /** `null` until the currency is known. */
  readonly currency: CurrencyInfo | null;
  readonly currencies: readonly CurrencyCode[];
  /** The saved Goal has Contributions: its currency cannot change. */
  readonly currencyLocked: boolean;
  readonly today: CivilDate;
  /** The pace line, or null while Saved loads or target and date are not both set. */
  readonly pace: string | null;
  /** A saved Goal: its top actions show. */
  readonly editing: boolean;
  readonly archived: boolean;
  readonly invalid: boolean;
  /** Unsaved edits: the Recurring contribution action waits for a clean form. */
  readonly dirty: boolean;
  readonly change: (patch: Partial<GoalForm>) => void;
  readonly touch: (field: TouchedField) => void;
  readonly save: () => void;
  readonly remove: () => void;
  readonly toggleArchive: () => void;
  /** Closes the editor and opens the Recurring contribution dialog over the Goal page (B25). */
  readonly contribute: () => void;
}
