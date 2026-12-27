import type { Book, CivilDate, Goal, GoalTotalDisplay, TotalAmount } from '@/domain';
import { capRows } from '@/shared/lib/cap-rows';
import type { LoadState } from '@/shared/lib/load-status';
import { pinnedEmptyText } from '@/shared/lib/overview-card-texts';

import { type GoalCardModel, goalCard } from './goal-card';
import { NO_GOALS_OR_LOANS_TEXT, NOTHING_TO_SHOW_TEXT } from './goal-text';
import { type LoanCardModel, type LoanItem, loanCard, pinnedOpenLoans } from './loan-card';

/** Rows the Overview Goals & Loans card shows before "+N more in Plan". */
export const GOALS_LOANS_CARD_ROWS = 5;

export type GoalsLoansRow =
  | { readonly kind: 'goal'; readonly card: GoalCardModel }
  | { readonly kind: 'loan'; readonly card: LoanCardModel };

/** Which rows the card shows, and the empty text when there are none. */
export interface GoalsLoansPick {
  readonly rows: readonly GoalsLoansRow[];
  readonly more: number;
  /** Decided from the open (non-archived) Goals and Loans only; null when rows show. */
  readonly empty: string | null;
}

/** What the card's container hands its view. */
export interface GoalsLoansCardPage extends LoadState {
  readonly rows: readonly GoalsLoansRow[];
  readonly more: number;
  readonly empty: string | null;
  readonly books: readonly Book[];
}

/** The pinned Goals, in the order given: the ones whose Saved the card must read. */
export function pinnedGoals(goals: readonly Goal[]): Goal[] {
  return goals.filter((goal) => goal.isPinned);
}

/**
 * Pinned Goals not yet reached, then pinned Loans not settled, each in the order given, capped.
 * `goals` are the open Goals and `saved` has one amount per pinned Goal, in `pinnedGoals` order.
 */
export function pickGoalsLoans(input: {
  goals: readonly Goal[];
  saved: readonly TotalAmount[];
  loans: readonly LoanItem[];
  today: CivilDate;
  display: GoalTotalDisplay;
}): GoalsLoansPick {
  const { goals, saved, loans, today, display } = input;
  const pinned = pinnedGoals(goals);
  const goalRows: GoalsLoansRow[] = pinned
    .map((goal, at) => goalCard({ goal, saved: saved[at] ?? 0, today, display }))
    .filter((card) => card.stats?.reached !== true)
    .map((card) => ({ kind: 'goal', card }));
  const loanRows: GoalsLoansRow[] = pinnedOpenLoans(loans).map((item) => ({
    kind: 'loan',
    card: loanCard(item),
  }));
  const all = [...goalRows, ...loanRows];
  if (all.length > 0) {
    const { shown, more } = capRows(all, GOALS_LOANS_CARD_ROWS);
    return { rows: shown, more, empty: null };
  }
  const empty = pinnedEmptyText({
    total: goals.length + loans.length,
    anyPinned: pinned.length > 0 || loans.some((item) => item.loan.isPinned),
    none: NO_GOALS_OR_LOANS_TEXT,
    pinnedButHidden: NOTHING_TO_SHOW_TEXT,
  });
  return { rows: [], more: 0, empty };
}
