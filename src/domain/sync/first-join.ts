import { DEFAULT_ACCOUNT_ID } from '../accounts/account';
import { remapAccountIds } from '../accounts/id-remap';
import { HOME_BOOK_ID } from '../books/book';
import type { UtcMillis } from '../dates/instant';
import { nextStamp } from '../recently-deleted/restore-stamp';
import type { BackupAccountRow, BackupData } from '../snapshot/backup-row-schemas';
import { type BackupTableName, SYNCED_BACKUP_TABLES } from '../snapshot/backup-schema';
import { type CurrencyClash, type NamedFile, settleCurrencies } from './currency-merge';
import { columnsOf, type DeviceFile } from './device-file';
import { type FieldChange, mapFields, mapJsonFields, parsedJson } from './json-fields';
import { collectMarkers } from './markers';
import { changesFrom, mergeData, type MergeResult } from './merge';
import { filledFrom, rowKey, winnerOf } from './merge-row';
import { settleStarters, STARTER_IDS } from './starter-categories';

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
    const list: unknown = typeof field === 'string' ? parsedJson(field) : field;
    if (!Array.isArray(list) || !list.includes(DEFAULT_ACCOUNT_ID)) return undefined;
    const moved = remapAccountIds(list.map(String), remap);
    return typeof field === 'string' ? JSON.stringify(moved) : moved;
  };
  return change;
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

/** The newest version of one Account in the files, with the columns its file has. */
function newestAccount(files: readonly DeviceFile[], id: string) {
  const versions = files.flatMap((file) =>
    file.data.accounts
      .filter((account) => account.id === id)
      .map((row) => ({ row, columns: file.columns.accounts, group: null })),
  );
  return versions.length === 0 ? null : winnerOf(versions);
}

/**
 * The stamp for the Account that takes the Entries: `now`, but past every Delete Marker for its id
 * and past its newest version, so that neither wins when this Device's clock is behind.
 */
function accountStamp(
  local: BackupData,
  files: readonly NamedFile[],
  id: string,
  now: UtcMillis,
): UtcMillis {
  const all = [{ data: local, columns: columnsOf(local) }, ...files];
  const markers = collectMarkers(all.map((file) => file.data));
  const version = newestAccount(all, id)?.row.updated_at ?? -1;
  return nextStamp(now, Math.max(version, markers.newest('accounts', id)));
}

/**
 * The first of `default_<currency>`, `default_<currency>_2`, ... that can take this currency's
 * Entries: here and on Drive it is free, or an open Account in this currency.
 */
function otherDefaultId(local: BackupData, files: readonly NamedFile[], currency: string): string {
  const fits = (account: BackupAccountRow | undefined): boolean =>
    account === undefined || (account.is_closed === 0 && account.currency === currency);
  const first = `${DEFAULT_ACCOUNT_ID}_${currency}`;
  let id = first;
  for (let next = 2; ; next += 1) {
    const here = local.accounts.find((account) => account.id === id);
    if (fits(here) && fits(newestAccount(files, id)?.row)) return id;
    id = `${first}_${String(next)}`;
  }
}

/**
 * The row to add under `id`, an id `otherDefaultId` gave. When Drive has that id, its newest
 * row has what the person set, so those fields stay.
 */
function otherDefault(
  mine: BackupAccountRow,
  files: readonly NamedFile[],
  id: string,
  stamp: UtcMillis,
): BackupAccountRow {
  const name = `${mine.name} (${mine.currency})`;
  const made = { ...mine, id, name, is_default: 0, updated_at: stamp };
  const theirs = newestAccount(files, id);
  if (theirs?.row.currency !== mine.currency) return made;
  const held = Object.entries(theirs.row).filter(([column]) => theirs.columns.has(column));
  // Stamped anew, so that a marker cannot remove an Account that rows still name.
  return { ...made, ...(Object.fromEntries(held) as Partial<BackupAccountRow>), updated_at: stamp };
}

/**
 * A row this Device already has under the id that takes the Entries: its newest version, here or
 * on Drive, stamped anew so that a marker cannot remove it.
 */
function heldDefault(
  local: BackupData,
  files: readonly NamedFile[],
  mine: BackupAccountRow,
  stamp: UtcMillis,
): BackupAccountRow {
  const here = { data: local, columns: columnsOf(local) };
  const newest = newestAccount([here, ...files], mine.id);
  return { ...(newest === null ? mine : filledFrom(newest, mine)), updated_at: stamp };
}

/**
 * Keeps this Device's Default Account beside one of another currency, under the id
 * `otherDefaultId` gives. No amount and no currency changes.
 */
function keepOtherDefault(
  local: BackupData,
  files: readonly NamedFile[],
  now: UtcMillis,
): { data: BackupData; movedTo: string | null } {
  const kept = { data: local, movedTo: null };
  const mine = local.accounts.find((account) => account.id === DEFAULT_ACCOUNT_ID);
  const theirs = newestAccount(files, DEFAULT_ACCOUNT_ID)?.row ?? null;
  if (mine === undefined || theirs === null || mine.currency === theirs.currency) return kept;
  const id = otherDefaultId(local, files, mine.currency);
  const moved = moveDefault(local, id, now);
  if (moved === null) return kept;
  const stamp = accountStamp(local, files, id, now);
  const held = local.accounts.find((account) => account.id === id);
  if (held !== undefined) {
    const stamped = heldDefault(local, files, held, stamp);
    const accounts = moved.accounts.map((row) => (row === held ? stamped : row));
    return { data: { ...moved, accounts }, movedTo: id };
  }
  const accounts = [...moved.accounts, otherDefault(mine, files, id, stamp)];
  return { data: { ...moved, accounts }, movedTo: id };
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

// An older file of a second Device still has a deleted row, which must not count as being on Drive.
function withoutDeletedCategories(files: readonly NamedFile[]): NamedFile[] {
  const markers = collectMarkers(files.map((file) => file.data));
  return files.map((file) => ({
    ...file,
    data: {
      ...file.data,
      categories: file.data.categories.filter(
        (row) => row.updated_at > markers.newest('categories', row.id),
      ),
    },
  }));
}

/**
 * Combine: a Device with data joins Drive. The result is what to write over `local`, and its
 * `data` is what to upload. `here` is this Device's name. `movedDefaultTo`: the id this Device's
 * Default Account now has, so that what names it outside the synced data can follow.
 */
export function joinData(
  local: BackupData,
  drive: readonly NamedFile[],
  here: string,
  now: UtcMillis,
): (MergeResult & { readonly movedDefaultTo: string | null }) | CurrencyClash {
  const moved = keepOtherDefault(local, drive, now);
  const live = withoutDeletedCategories(drive);
  const prepared = settleStarters(withoutReplaced(moved.data, live), live);
  const plan = mergeData(prepared, drive, new Set());
  const settled = settleCurrencies(prepared, plan, [{ device: here, data: local }, ...drive]);
  if ('kind' in settled) return settled;
  return { ...changesFrom(local, settled.data), movedDefaultTo: moved.movedTo };
}
