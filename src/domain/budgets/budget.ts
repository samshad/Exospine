import type { AccountId } from '../accounts/account';
import type { BookId } from '../books/book';
import type { CategoryId } from '../categories/category';
import type { CivilDate } from '../dates/civil-date';
import type { CategoryKind } from '../entries/entry-facts';
import type { RepeatUnit } from '../entries/entry';
import { hasIdShape } from '../id-shape';
import type { CurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';
import { err, ok, type Result } from '../result';

export type BudgetId = string & { readonly __brand: 'BudgetId' };

/** Letters, digits, `-` and `_`, 1 to 64 characters; the only way to make a BudgetId from text. */
export function parseBudgetId(text: string): Result<BudgetId, 'invalid-id'> {
  return hasIdShape(text) ? ok(text as BudgetId) : err('invalid-id');
}

/** Automatic: rules decide what counts. Manual: only Entries put on it (02 §2.6). */
export const BUDGET_KINDS = ['automatic', 'manual'] as const;
export type BudgetKind = (typeof BUDGET_KINDS)[number];

/** How Category Limits are stored: a fixed amount or a share of the parent (02 §2.6). */
export const LIMIT_MODES = ['fixed', 'percentage'] as const;
export type LimitMode = (typeof LIMIT_MODES)[number];

/** Daily to yearly, or a custom range (one period from start to end; no end runs on). */
export type BudgetPeriodUnit = RepeatUnit | 'custom';

/** Every field of 02 §2.6. */
export interface Budget {
  readonly id: BudgetId;
  readonly name: string;
  readonly currency: CurrencyCode;
  readonly bookId: BookId;
  readonly kind: BudgetKind;
  readonly side: CategoryKind;
  readonly amount: MinorUnits;
  readonly limitMode: LimitMode;
  readonly periodUnit: BudgetPeriodUnit;
  readonly periodLength: number;
  readonly startDate: CivilDate;
  readonly endDate: CivilDate | null;
  readonly accountIds: readonly AccountId[];
  readonly includedCategoryIds: readonly CategoryId[];
  readonly excludedCategoryIds: readonly CategoryId[];
  readonly countBalanceCorrections: boolean;
  readonly countLoanEntries: boolean;
  readonly countGoalDeposits: boolean;
  readonly colour: number | null;
  readonly isPinned: boolean;
  readonly isArchived: boolean;
  readonly sortOrder: number;
}

/** What a Budget total shows: what is left, or what was spent (the per-device preference). */
export type BudgetTotalDisplay = 'remaining' | 'spent';
