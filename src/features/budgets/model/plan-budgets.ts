import {
  type Book,
  type BookId,
  type BookScope,
  type Budget,
  type BudgetId,
  type BudgetTotals,
  type BudgetTotalDisplay,
  budgetEnded,
  budgetPercent,
  budgetProgress,
  type CivilDate,
  type CurrencyCode,
  hasActiveBusinessBook,
  isInBookScope,
  isWarningTone,
  type MinorUnits,
  negateTotal,
  type PercentPrecision,
  type ProgressBand,
  type ProgressStatus,
  type TotalAmount,
} from '@/domain';

import type { LoadState } from '@/shared/lib/load-status';

import { remainingFigure } from './budget-detail-data';
import { DELETED_BOOK_TEXT } from '@/shared/lib/common-texts';

import { AMOUNT_WORD } from './budget-text';

/** The meter and the amount line of a row, once its totals have loaded. */
export interface RowMeter {
  readonly ratio: number | null;
  readonly band: ProgressBand | null;
  readonly warning: boolean;
  /** The share the badge shows, floored to the Percentage precision; format it for display. */
  readonly percent: number | null;
  readonly status: ProgressStatus | null;
  /** The first amount: what is left, or what was spent. */
  readonly lead: TotalAmount;
  readonly word: string;
  /** Remaining display below zero: the lead is the positive overshoot (its colour is `red`). */
  readonly exceeded: boolean;
  /** The lead is drawn red: exceeded, and only for an Expense Budget (`remainingFigure`; earning past a target is good news). */
  readonly red: boolean;
}

export interface PlanBudgetRow {
  readonly id: BudgetId;
  readonly name: string;
  readonly currency: CurrencyCode;
  readonly amount: MinorUnits;
  readonly meter: RowMeter | null;
}

export interface BudgetGroup {
  readonly key: string;
  /** The Book's name, or null when the page shows no Book headings. */
  readonly title: string | null;
  readonly rows: readonly PlanBudgetRow[];
}

export interface PlanBudgetsModel {
  readonly isEmpty: boolean;
  readonly live: readonly BudgetGroup[];
  readonly past: readonly PlanBudgetRow[];
  readonly archived: readonly PlanBudgetRow[];
}

/** The Budgets of the viewed Books; Plan lists them whatever "Show on Overview" says. */
export function budgetsInScope(budgets: readonly Budget[], scope: BookScope): Budget[] {
  return budgets.filter((budget) => isInBookScope(budget.bookId, scope));
}

/** The Budgets that need a total: not archived. */
export function unarchived(budgets: readonly Budget[]): Budget[] {
  return budgets.filter((budget) => !budget.isArchived);
}

/** What a row needs beyond its Budget: the loaded totals and how to show them. */
export interface RowInput {
  readonly totals: ReadonlyMap<BudgetId, BudgetTotals>;
  readonly display: BudgetTotalDisplay;
  readonly precision: PercentPrecision;
}

export interface PlanBudgetsInput extends RowInput {
  readonly budgets: readonly Budget[];
  readonly books: readonly Book[];
  readonly today: CivilDate;
}

function leadOf(
  display: BudgetTotalDisplay,
  exceeded: boolean,
  remaining: TotalAmount,
  spent: TotalAmount,
): TotalAmount {
  if (display === 'spent') return spent;
  return exceeded ? negateTotal(remaining) : remaining;
}

function wordOf(display: BudgetTotalDisplay, exceeded: boolean, side: Budget['side']): string {
  if (!exceeded) return AMOUNT_WORD[display];
  return side === 'income' ? AMOUNT_WORD.above : AMOUNT_WORD.over;
}

/** The row of one Budget; a row whose totals have not loaded has no meter. */
export function rowOf(budget: Budget, input: RowInput): PlanBudgetRow {
  const totals = input.totals.get(budget.id);
  const base = {
    id: budget.id,
    name: budget.name,
    currency: budget.currency,
    amount: budget.amount,
  };
  if (totals === undefined) return { ...base, meter: null };
  const progress = budgetProgress(budget, totals.realized);
  const exceeded = input.display === 'remaining' && progress.overspent;
  return {
    ...base,
    meter: {
      ratio: progress.ratio,
      band: progress.band,
      warning: isWarningTone(budget.side, progress.band === 'over'),
      percent: budgetPercent(progress, input.precision),
      status: progress.status,
      lead: leadOf(input.display, exceeded, progress.remaining, totals.realized),
      word: wordOf(input.display, exceeded, budget.side),
      exceeded,
      red: exceeded && remainingFigure(budget, progress).red,
    },
  };
}

/**
 * Budgets as rows grouped by Book in the `books` order (unknown Books last). `showTitles` gets the
 * number of groups and decides whether they carry the Book name; without titles all rows share one group.
 */
export function groupsOf(
  budgets: readonly Budget[],
  books: readonly Book[],
  input: RowInput,
  showTitles: (groups: number) => boolean,
): BudgetGroup[] {
  if (budgets.length === 0) return [];
  const order: BookId[] = books.map((book) => book.id);
  for (const budget of budgets) if (!order.includes(budget.bookId)) order.push(budget.bookId);
  const owners = order.filter((bookId) => budgets.some((budget) => budget.bookId === bookId));
  if (!showTitles(owners.length)) {
    return [{ key: 'all', title: null, rows: budgets.map((budget) => rowOf(budget, input)) }];
  }
  return owners.map((bookId) => ({
    key: bookId,
    title: books.find((book) => book.id === bookId)?.name ?? DELETED_BOOK_TEXT,
    rows: budgets
      .filter((budget) => budget.bookId === bookId)
      .map((budget) => rowOf(budget, input)),
  }));
}

/** Live Budgets grouped by Book (no headings with only Home), then Past and Archived (story 2 to 5). */
export function planBudgets(input: PlanBudgetsInput): PlanBudgetsModel {
  const { budgets, books, today } = input;
  const active = budgets.filter((budget) => !budget.isArchived);
  const rows = (list: readonly Budget[]) => list.map((budget) => rowOf(budget, input));
  return {
    isEmpty: budgets.length === 0,
    live: groupsOf(
      active.filter((budget) => !budgetEnded(budget, today)),
      books,
      input,
      () => hasActiveBusinessBook(books),
    ),
    past: rows(active.filter((budget) => budgetEnded(budget, today))),
    archived: rows(budgets.filter((budget) => budget.isArchived)),
  };
}

/** The row of each Budget by id, for a page that orders them its own way (Manage). */
export function rowsOf(
  budgets: readonly Budget[],
  input: RowInput,
): ReadonlyMap<BudgetId, PlanBudgetRow> {
  return new Map(budgets.map((budget) => [budget.id, rowOf(budget, input)]));
}

/** What the section's container hands its view: the load state and, once ready, the model. */
export interface PlanBudgetsPage extends LoadState {
  readonly model: PlanBudgetsModel | null;
}
