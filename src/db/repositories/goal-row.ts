import { type Goal, minorUnits, parseCivilDate, parseCurrencyCode, parseGoalId } from '@/domain';

import {
  type ColumnKind,
  LIST_ROW_KINDS,
  type ListRowFields,
  listRowSnapshot,
} from './row-snapshot';
import type { SqlValue } from '../client/db-client';
import { GOAL_COLUMNS, readColumns } from './table-columns';

export interface GoalRow extends ListRowFields {
  currency: string;
  target_amount: number;
  target_date: string | null;
}

/** The stored columns a read needs, in the order of `GOAL_COLUMNS` without the two stamps. */
export const GOAL_SELECT = readColumns(GOAL_COLUMNS);

/** The only place that knows the goals column names; null if the row is unreadable. */
export function rowToGoal(row: GoalRow): Goal | null {
  const id = parseGoalId(row.id);
  const currency = parseCurrencyCode(row.currency);
  const targetAmount = minorUnits(row.target_amount);
  const targetDate = row.target_date === null ? null : parseCivilDate(row.target_date);
  if (!id.ok || !currency.ok || !targetAmount.ok) return null;
  if (targetDate !== null && !targetDate.ok) return null;
  return {
    id: id.value,
    name: row.name,
    currency: currency.value,
    targetAmount: targetAmount.value,
    targetDate: targetDate === null ? null : targetDate.value,
    colour: row.colour,
    icon: row.icon,
    emoji: row.emoji,
    isPinned: row.is_pinned === 1,
    isArchived: row.is_archived === 1,
    sortOrder: row.sort_order,
  };
}

/** The columns `goalEditParams` binds, in the same order. */
export const GOAL_EDIT_COLUMNS = [
  'name',
  'currency',
  'target_amount',
  'target_date',
  'colour',
  'icon',
  'emoji',
  'is_pinned',
] as const;

/** The editable fields in the order the create and update statements bind them. */
export function goalEditParams(goal: Goal): SqlValue[] {
  return [
    goal.name,
    goal.currency,
    goal.targetAmount,
    goal.targetDate,
    goal.colour,
    goal.icon,
    goal.emoji,
    goal.isPinned ? 1 : 0,
  ];
}

/** What each stored `goals` column holds: text or a number, `?` when it may also be null. */
export const GOAL_COLUMN_KINDS: Record<keyof GoalRow, ColumnKind> = {
  id: 'text',
  name: 'text',
  currency: 'text',
  target_amount: 'number',
  target_date: 'text?',
  ...LIST_ROW_KINDS,
};

/** The Goal as a stored `goals` row (no stamps), so reading it back reuses `rowToGoal`. */
export function goalSnapshot(goal: Goal): Record<string, SqlValue> {
  return listRowSnapshot(goal.id, GOAL_EDIT_COLUMNS, goalEditParams(goal), goal);
}
