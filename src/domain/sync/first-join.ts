import { DEFAULT_ACCOUNT_ID } from '../accounts/account';
import { remapAccountIds } from '../accounts/id-remap';
import { HOME_BOOK_ID } from '../books/book';
import { STARTER_CATEGORIES } from '../categories/starter-categories';
import type { UtcMillis } from '../dates/instant';
import type { BackupAccountRow, BackupData } from '../snapshot/backup-row-schemas';
import { type BackupTableName, SYNCED_BACKUP_TABLES } from '../snapshot/backup-schema';
import { type CurrencyClash, type NamedFile, settleCurrencies } from './currency-merge';
import { type FieldChange, mapFields, mapJsonFields } from './json-fields';
import { changesFrom, mergeData, type MergeResult } from './merge';
import { rowKey, winnerOf } from './merge-row';

const STARTER_IDS: ReadonlySet<string> = new Set(STARTER_CATEGORIES.map((c) => c.id));

/** The tables a new Device has rows in; each row must be as it was made. */
const SEEDED: ReadonlySet<BackupTableName> = new Set([
  'books',
  'accounts',
  'categories',
  'synced_settings',
]);

const unchanged = (row: { created_at: number; updated_at: number }): boolean =>
  row.created_at === row.updated_at;

/** A Device that holds nothing a person made (a Device without a Main Currency included). */
export function isUntouched(data: BackupData): boolean {
  return (
    data.books.every((book) => book.id === HOME_BOOK_ID && book.updated_at === 0) &&
    data.accounts.every((account) => account.id === DEFAULT_ACCOUNT_ID && unchanged(account)) &&
    data.categories.every((category) => STARTER_IDS.has(category.id) && unchanged(category)) &&
    data.synced_settings.every((setting) => setting.key === 'mainCurrency') &&
    SYNCED_BACKUP_TABLES.every((table) => SEEDED.has(table) || data[table].length === 0)
  );
}

/** Moves every name of the Default Account in a row, in its JSON texts and lists too. */
function moveTo(to: string): FieldChange {
  const remap = [{ from: String(DEFAULT_ACCOUNT_ID), to }];
  const change: FieldChange = (key, field) => {
    if (key === 'account_id' || key === 'accountId') {
      return field === DEFAULT_ACCOUNT_ID ? to : undefined;
    }
    if ((key === 'filter' || key === 'rows_json') && typeof field === 'string') {
      return mapJsonFields(field, change);
    }
    if (key !== 'account_ids' && key !== 'accountIds') return undefined;
    const list: unknown = typeof field === 'string' ? parsedList(field) : field;
    if (!Array.isArray(list) || !list.includes(DEFAULT_ACCOUNT_ID)) return undefined;
    const moved = remapAccountIds(list.map(String), remap);
    return typeof field === 'string' ? JSON.stringify(moved) : moved;
  };
  return change;
}

function parsedList(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** This Device's data with the Default Account moved to `to`; null when nothing names it. */
function moveDefault(data: BackupData, to: string, now: UtcMillis): BackupData | null {
  const change = moveTo(to);
  const move = <R extends object>(rows: readonly R[]): readonly R[] =>
    rows.map((row) => {
      const next = mapFields(row, change) as R;
      return next === row ? row : { ...next, updated_at: now };
    });
  const moved = {
    ...data,
    entries: move(data.entries),
    loans: move(data.loans),
    budgets: move(data.budgets),
    saved_reports: move(data.saved_reports),
    recently_deleted: move(data.recently_deleted),
  };
  const tables = ['entries', 'loans', 'budgets', 'saved_reports', 'recently_deleted'] as const;
  const named = tables.some((table) => moved[table].some((row, at) => row !== data[table][at]));
  return named ? moved : null;
}

/** The newest version of one Account in the Drive files, with the columns its file has. */
function driveAccount(files: readonly NamedFile[], id: string) {
  const versions = files.flatMap((file) =>
    file.data.accounts
      .filter((account) => account.id === id)
      .map((row) => ({ row, columns: file.columns.accounts, group: null })),
  );
  return versions.length === 0 ? null : winnerOf(versions);
}

/**
 * The row of `default_<currency>` to add. A Device that joined in this currency before made one:
 * its newest row has what the person set, so those fields stay.
 */
function otherDefault(
  mine: BackupAccountRow,
  files: readonly NamedFile[],
  id: string,
  now: UtcMillis,
): BackupAccountRow {
  const name = `${mine.name} (${mine.currency})`;
  const made = { ...mine, id, name, is_default: 0, updated_at: now };
  const theirs = driveAccount(files, id);
  if (theirs?.row.currency !== mine.currency) return made;
  const held = Object.entries(theirs.row).filter(([column]) => theirs.columns.has(column));
  // Stamped `now`, so that an old marker cannot remove an Account that rows still name.
  return { ...made, ...(Object.fromEntries(held) as Partial<BackupAccountRow>), updated_at: now };
}

/**
 * Keeps this Device's Default Account beside one of another currency, as `default_<currency>`.
 * No amount and no currency changes.
 */
function keepOtherDefault(
  local: BackupData,
  files: readonly NamedFile[],
  now: UtcMillis,
): BackupData {
  const mine = local.accounts.find((account) => account.id === DEFAULT_ACCOUNT_ID);
  const theirs = driveAccount(files, DEFAULT_ACCOUNT_ID)?.row ?? null;
  if (mine === undefined || theirs === null || mine.currency === theirs.currency) return local;
  const id = `${DEFAULT_ACCOUNT_ID}_${mine.currency}`;
  const moved = moveDefault(local, id, now);
  if (moved === null) return local;
  if (local.accounts.some((account) => account.id === id)) return moved;
  return { ...moved, accounts: [...moved.accounts, otherDefault(mine, files, id, now)] };
}

/** The rows of which the Drive version wins over this Device's, however old it is. */
function isDriveFirst(table: BackupTableName, key: string): boolean {
  if (table === 'synced_settings') return true;
  if (table === 'books') return key === HOME_BOOK_ID;
  if (table === 'accounts') return key === DEFAULT_ACCOUNT_ID;
  return table === 'categories' && STARTER_IDS.has(key);
}

/** Without the rows and markers of this Device that the Drive rows replace. */
function withoutReplaced(local: BackupData, files: readonly NamedFile[]): BackupData {
  const tables = ['synced_settings', 'books', 'accounts', 'categories'] as const;
  const replaced = new Set(
    tables.flatMap((table) =>
      files.flatMap((file) =>
        file.data[table]
          .map((row) => rowKey(table, row))
          .filter((key) => isDriveFirst(table, key))
          .map((key) => `${table}\n${key}`),
      ),
    ),
  );
  const keep = <R extends object>(table: BackupTableName, rows: readonly R[]): R[] =>
    rows.filter((row) => !replaced.has(`${table}\n${rowKey(table, row)}`));
  return {
    ...local,
    synced_settings: keep('synced_settings', local.synced_settings),
    books: keep('books', local.books),
    accounts: keep('accounts', local.accounts),
    categories: keep('categories', local.categories),
    delete_markers: local.delete_markers.filter(
      (marker) => !replaced.has(`${marker.table_name}\n${marker.row_id}`),
    ),
  };
}

/**
 * Combine: a Device with data joins Drive. The result is what to write over `local`, and its
 * `data` is what to upload. `here` is this Device's name.
 */
export function joinData(
  local: BackupData,
  drive: readonly NamedFile[],
  here: string,
  now: UtcMillis,
): MergeResult | CurrencyClash {
  const prepared = withoutReplaced(keepOtherDefault(local, drive, now), drive);
  const plan = mergeData(prepared, drive, new Set());
  const settled = settleCurrencies(prepared, plan, [{ device: here, data: local }, ...drive]);
  return 'kind' in settled ? settled : changesFrom(local, settled.data);
}
