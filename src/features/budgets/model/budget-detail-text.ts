import { type CategoryKind, countedLabel } from '@/domain';
import { EARNED_TEXT, REMAINING_TEXT, SPENT_TEXT } from '@/shared/lib/common-texts';

/** The Budget detail texts (plan §6, stories 48 to 61), built once here. */
export const DETAIL_KICKER: Record<CategoryKind, string> = {
  expense: 'Expense budget',
  income: 'Income budget',
};
export { ARCHIVED_BADGE_TEXT } from '@/shared/lib/common-texts';
export const NEW_ENTRY_TEXT = 'New Entry';
export const SHOW_ALL_TEXT = 'Show all';
export const NO_COUNTED_ENTRIES_TEXT = 'No entries count in this budget yet.';
export const DETAIL_LOAD_FAILED_TEXT = 'Could not load the budget.';
export const BUDGET_GONE_TEXT = 'This budget no longer exists.';
export const CURRENT_PERIOD_TEXT = 'Current period';
export const PAST_PERIOD_TEXT = 'Past period';

/** The hero's headline for each Side and answer: `over` is Remaining below zero (Q2, story 49). */
export const HERO_LABEL = {
  remaining: REMAINING_TEXT,
  overExpense: 'Overspent',
  overIncome: 'Exceeded',
  spentExpense: SPENT_TEXT,
  spentIncome: EARNED_TEXT,
} as const;

/** The refund note: refunds outweigh what was spent or earned (Q2). */
export const REFUND_NOTE: Record<CategoryKind, string> = {
  expense: 'Refunds are more than spending this period.',
  income: 'Refunds are more than earnings this period.',
};

/** "1 day", "5 days". */
export const daysText = (days: number): string =>
  countedLabel(days, { singular: 'day', plural: 'days' });
