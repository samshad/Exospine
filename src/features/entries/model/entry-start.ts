import {
  type Book,
  type BookId,
  type Category,
  type CategoryId,
  type CategoryKind,
  type CivilDate,
  type BudgetId,
  type CurrencyCode,
  type CurrencyInfo,
  formatAmount,
  type Goal,
  type GoalId,
  isActiveBook,
  type NumberMarks,
  PREFILLED_TAX,
} from '@/domain';

import type { EntryForm } from './entry-form';
import { budgetSeed } from './sections/budget';
import type { GoalSlice } from './sections/goal';
import { UPCOMING_SLICES } from './sections/schedule';
import type { SectionSlices } from './sections/section-model';

/** A New Entry's opening state (Add Scheduled, a Calendar day, a Budget, a Goal). */
export interface EntryStart {
  schedule?: 'upcoming' | undefined;
  date?: CivilDate | undefined;
  /** The Manual Budget to link (a link from a Budget's page). */
  budget?: BudgetId | undefined;
  /** The Budget's Book: counts as picked by hand, so a change of Account leaves it alone. */
  book?: BookId | undefined;
  /** The Budget's Side: sets Expense or Income. */
  side?: CategoryKind | undefined;
  /** The Goal to link (a quick deposit or Add Contribution). */
  goal?: GoalId | undefined;
  /** The amount to open with, in minor units. */
  amountMinor?: number | undefined;
  /** The Category to open with. */
  categoryId?: CategoryId | undefined;
}

/** The slices a New Entry opens with and counts as unedited; null when it opens plain. */
export function startSlices(start: EntryStart | undefined): SectionSlices | null {
  const goal: GoalSlice | null =
    start?.goal === undefined
      ? null
      : { goalId: start.goal, takesOut: false, stored: null, removed: false };
  const slices = {
    ...(start?.schedule === 'upcoming' ? UPCOMING_SLICES : {}),
    ...(start?.budget === undefined ? {} : budgetSeed(start.budget)),
    ...(goal === null ? {} : { goal, tax: PREFILLED_TAX }),
  };
  return Object.keys(slices).length === 0 ? null : slices;
}

/** What reads a Goal link's currency: every Goal (undefined until loaded) and the currency of a code. */
export interface AmountLookups {
  goals?: readonly Goal[] | undefined;
  optionalInfo: (code: CurrencyCode) => CurrencyInfo | undefined;
}

/**
 * The currency a starting amount is in: a Goal link's amount is in the Goal's minor units, so the
 * Goal's currency; else the form's (`fallback`). Undefined while the Goals load, so no wrong amount shows.
 */
export function startAmountCurrency(
  goalId: GoalId | undefined,
  known: AmountLookups,
  fallback: CurrencyInfo | null,
): CurrencyInfo | undefined {
  if (goalId === undefined) return fallback ?? undefined;
  if (known.goals === undefined) return undefined;
  const goal = known.goals.find((one) => one.id === goalId);
  return (
    (goal === undefined ? undefined : known.optionalInfo(goal.currency)) ?? fallback ?? undefined
  );
}

/** The starting amount as text (see `startAmountCurrency`); undefined when there is none. */
export function startAmountText(
  start: EntryStart | undefined,
  known: AmountLookups,
  fallback: CurrencyInfo | null,
  marks: NumberMarks,
): string | undefined {
  const currency = startAmountCurrency(start?.goal, known, fallback);
  if (start?.amountMinor === undefined || currency === undefined) return undefined;
  return formatAmount(start.amountMinor, currency, marks);
}

/** The core fields a New Entry opens with beyond the plain form: amount, a known active Book, and a known Category with its Kind (unless it disagrees with the address Side). */
export function startCore(
  start: EntryStart | undefined,
  { categories, books }: { categories: readonly Category[]; books: readonly Book[] },
  amountText: string | undefined,
): Partial<EntryForm> {
  const found = categories.find((one) => one.id === start?.categoryId);
  // A Side the Category's kind disagrees with wins: the Category is left empty.
  const category =
    found !== undefined && (start?.side ?? found.kind) !== found.kind ? undefined : found;
  const book = books.find((one) => one.id === start?.book && isActiveBook(one));
  return {
    ...(amountText === undefined ? {} : { amountText }),
    ...(book === undefined ? {} : { bookId: book.id, bookPickedByHand: true }),
    ...(category === undefined || category.isArchived
      ? {}
      : { categoryId: category.id, mode: category.kind }),
  };
}

/** What a new Transfer opens with beyond From: the To Account, the amount and the Goal (a Goal link). */
export interface TransferPrefill {
  to?: string | undefined;
  amountMinor?: number | undefined;
  goal?: GoalId | undefined;
}

/** The Transfer prefill the address asks for; undefined when it asks for none. */
export function transferPrefill(
  start: EntryStart | undefined,
  to: string | undefined,
): TransferPrefill | undefined {
  if (to === undefined && start?.amountMinor === undefined && start?.goal === undefined)
    return undefined;
  return { to, amountMinor: start?.amountMinor, goal: start?.goal };
}
