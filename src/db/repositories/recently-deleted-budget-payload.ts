import { type BudgetLimit, type ItemPayload } from '@/domain';

import {
  BUDGET_COLUMN_KINDS,
  BUDGET_LIMIT_COLUMN_KINDS,
  budgetSnapshot,
  type BudgetLimitRow,
  limitSnapshot,
  type BudgetRow,
  rowToBudget,
  rowToBudgetLimit,
} from './budget-row';
import { type Json } from '@/shared/lib/json-guards';
import { allOf, rowOfKinds } from './json-guards';

type BudgetPayload = Extract<ItemPayload, { type: 'budget' }>;
const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** The stored rows of a payload's limits. */
export const limitsToJson = (limits: readonly BudgetLimit[]) => limits.map(limitSnapshot);

/** The text kept in `rows_json` for a Budget item. */
export function budgetPayloadToJson(payload: BudgetPayload): string {
  return JSON.stringify({
    type: 'budget',
    budget: budgetSnapshot(payload.budget),
    limits: limitsToJson(payload.limits),
    manualEntryIds: payload.manualEntryIds,
    excludedEntryIds: payload.excludedEntryIds,
  });
}

/** Every limit read from a stored list; null when the list or any limit is unreadable. */
export function limitsFromJson(raw: unknown): BudgetLimit[] | null {
  return allOf(raw, (item) => {
    const limit = rowOfKinds<BudgetLimitRow>(BUDGET_LIMIT_COLUMN_KINDS, item);
    return limit === null ? null : rowToBudgetLimit(limit);
  });
}

/** The Budget payload kept in `rows_json`; null when any field is unreadable. */
export function budgetPayloadFromJson(value: Json): BudgetPayload | null {
  const row = rowOfKinds<BudgetRow>(BUDGET_COLUMN_KINDS, value.budget);
  const budget = row === null ? null : rowToBudget(row);
  const limits = limitsFromJson(value.limits);
  const { manualEntryIds, excludedEntryIds } = value;
  if (budget === null || limits === null) return null;
  if (!isTextList(manualEntryIds) || !isTextList(excludedEntryIds)) return null;
  return {
    type: 'budget',
    budget,
    limits,
    manualEntryIds,
    excludedEntryIds,
  };
}
