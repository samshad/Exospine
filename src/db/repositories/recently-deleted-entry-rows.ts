import type { Entry } from '@/domain';

import type { SqlValue } from '../client/db-client';
import { ENTRY_COLUMNS } from './entry-columns';
import { type EntryRow, entryParams, rowToEntry } from './entry-row';
import { isCount, isRecord, isText, nullable } from '@/shared/lib/json-guards';

/** Stored `entries` columns that must hold text, a number, or a number or null (the rest: text or null). */
const TEXT_COLUMNS = [
  'id',
  'kind',
  'direction',
  'status',
  'currency',
  'occurred_on',
  'title',
  'note',
  'excluded_budget_ids',
];
const NUMBER_COLUMNS = [
  'amount',
  'tax_is_manual',
  'goal_takes_out',
  'next_occurrence_created',
  'created_at',
  'updated_at',
];
const NULLABLE_NUMBER_COLUMNS = [
  'time_of_day',
  'tax_rate',
  'tax_amount',
  'equivalent_amount',
  'repeat_every',
  'series_day',
  'loan_interest_amount',
];

/** Columns a later migration added: 0442, 0332 and 0333. */
const ADDED_COLUMNS = ['tax_filing_id', 'goal_takes_out', 'loan_interest_amount'];

export function snapshotOf(entry: Entry): Record<string, SqlValue> {
  const values = entryParams(entry);
  const row: Record<string, SqlValue> = {};
  ENTRY_COLUMNS.forEach((column, index) => {
    row[column] = values[index] ?? null;
  });
  return row;
}

function isEntryRow(value: unknown): value is EntryRow {
  if (!isRecord(value)) return false;
  const cellOk = (column: string): boolean => {
    const cell = value[column];
    // An item made before the column's migration has no such key; it reads as empty.
    if (ADDED_COLUMNS.includes(column) && cell === undefined) return true;
    if (TEXT_COLUMNS.includes(column)) return isText(cell);
    if (NUMBER_COLUMNS.includes(column)) return isCount(cell);
    if (NULLABLE_NUMBER_COLUMNS.includes(column)) return nullable(isCount)(cell);
    return nullable(isText)(cell);
  };
  return ENTRY_COLUMNS.every(cellOk);
}

export function entriesOf(rows: unknown): Entry[] | null {
  if (!Array.isArray(rows) || !rows.every(isEntryRow)) return null;
  const entries = rows.map(rowToEntry);
  return entries.every((entry) => entry !== null) ? entries : null;
}
