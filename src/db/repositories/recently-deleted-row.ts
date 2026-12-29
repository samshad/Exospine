import { ITEM_TYPES, jsonStringList, oneOf, type RecentlyDeletedItem, utcMillis } from '@/domain';

import type { SqlValue } from '../client/db-client';
import { optionalCurrency, optionalDate } from './entry-row';
import { payloadFromJson, payloadToJson } from './recently-deleted-payload';

/** True while the bin item `?` is still in the bin: a restore or Undo guard (one `?` param). */
export const BIN_EXISTS = 'EXISTS (SELECT 1 FROM recently_deleted WHERE id = ?)';

/** One stored `recently_deleted` row. */
export interface BinRow extends Record<string, SqlValue> {
  id: string;
  group_id: string;
  item_type: string;
  item_id: string;
  rows_json: string;
  title: string;
  amount_minor: number | null;
  currency: string | null;
  entry_date: string | null;
  account_ids: string;
  category_ids: string;
  book_ids: string;
  deleted_at: number;
  created_at: number;
  updated_at: number;
}

export const BIN_COLUMNS = [
  'id',
  'group_id',
  'item_type',
  'item_id',
  'rows_json',
  'title',
  'amount_minor',
  'currency',
  'entry_date',
  'account_ids',
  'category_ids',
  'book_ids',
  'deleted_at',
  'created_at',
  'updated_at',
] as const;

export const BIN_SELECT = BIN_COLUMNS.join(', ');

/**
 * One stored row as an item; null when it cannot be read, so one bad row never hides the rest. A
 * currency or date that cannot be read is null instead, and the item is still listed.
 */
export function rowToItem(row: BinRow): RecentlyDeletedItem | null {
  const itemType = oneOf(ITEM_TYPES, row.item_type);
  const payload = payloadFromJson(row.rows_json);
  if (itemType === null || payload === null) return null;
  return {
    id: row.id,
    groupId: row.group_id,
    itemType,
    itemId: row.item_id,
    payload,
    title: row.title,
    amountMinor: row.amount_minor,
    currency: optionalCurrency(row.currency),
    entryDate: optionalDate(row.entry_date),
    accountIds: jsonStringList(row.account_ids),
    categoryIds: jsonStringList(row.category_ids),
    bookIds: jsonStringList(row.book_ids),
    deletedAt: utcMillis(row.deleted_at),
    createdAt: utcMillis(row.created_at),
    updatedAt: utcMillis(row.updated_at),
  };
}

/** Values for `BIN_COLUMNS`, in the same order. */
export function itemParams(item: RecentlyDeletedItem): SqlValue[] {
  return [
    item.id,
    item.groupId,
    item.itemType,
    item.itemId,
    payloadToJson(item.payload),
    item.title,
    item.amountMinor,
    item.currency,
    item.entryDate,
    JSON.stringify(item.accountIds),
    JSON.stringify(item.categoryIds),
    JSON.stringify(item.bookIds),
    item.deletedAt,
    item.createdAt,
    item.updatedAt,
  ];
}
