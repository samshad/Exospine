import type { Entry } from '@/domain';

import type { SqlValue } from '../client/db-client';
import { type ColumnKind, rowOfKinds } from './json-guards';

export type { ColumnKind };
import { columnRow } from './table-columns';

/** What the stored columns every list row (a Goal, a Loan) shares hold. */
export const LIST_ROW_KINDS = {
  colour: 'number?',
  icon: 'text?',
  emoji: 'text?',
  is_pinned: 'number',
  is_archived: 'number',
  sort_order: 'number',
} as const satisfies Record<string, ColumnKind>;

/** A list row as a stored row (no stamps): its edit columns, then `is_archived` and `sort_order`. */
export function listRowSnapshot(
  id: string,
  editColumns: readonly string[],
  editParams: readonly SqlValue[],
  state: { readonly isArchived: boolean; readonly sortOrder: number },
): Record<string, SqlValue> {
  return {
    id,
    ...columnRow(editColumns, editParams),
    is_archived: state.isArchived ? 1 : 0,
    sort_order: state.sortOrder,
  };
}

/** The `rows_json` text of an item that is one row with Entries: `{ type, [type]: row, rows }`. */
export function rowWithEntriesJson(
  type: 'goal' | 'loan',
  row: Record<string, SqlValue>,
  entryRows: readonly Record<string, SqlValue>[],
): string {
  return JSON.stringify({ type, [type]: row, rows: entryRows });
}

/** The item's row (read from the stored `cell` by `readRow`) with its Entries; null when either is unreadable. */
export function rowWithEntriesFromJson<Row, Item>(
  kinds: Record<keyof Row & string, ColumnKind>,
  readRow: (row: Row) => Item | null,
  cell: unknown,
  entries: Entry[] | null,
): { item: Item; entries: Entry[] } | null {
  const row = rowOfKinds<Row>(kinds, cell);
  const item = row === null ? null : readRow(row);
  return item === null || entries === null ? null : { item, entries };
}

/** The columns a list row (a Goal, a Loan) shares in storage, besides its amounts. */
export interface ListRowFields extends Record<string, SqlValue> {
  id: string;
  name: string;
  colour: number | null;
  icon: string | null;
  emoji: string | null;
  is_pinned: number;
  is_archived: number;
  sort_order: number;
}
