import { DEFAULT_ACCOUNT_ID } from '../accounts/account';
import { HOME_BOOK_ID } from '../books/book';
import type {
  BackupData,
  BackupDeleteMarkerRow,
  BackupEntryRow,
  BackupSyncedSettingRow,
} from '../snapshot/backup-row-schemas';
import { type BackupTableName, SYNCED_BACKUP_TABLES } from '../snapshot/backup-schema';
import { settleAutoPayments } from './beaten-auto-pay';
import { columnsOf, type DeviceFile } from './device-file';
import { collectMarkers, type Markers } from './markers';
import {
  type Candidate,
  filledFrom,
  rowKey,
  sameRow,
  type Side,
  stampOf,
  transferGroups,
  winnerOf,
} from './merge-row';
import { countMissingLinks } from './missing-links';

export interface MergeResult {
  /** Rows to write: new here or different. Settings and markers are listed apart. */
  readonly upserts: BackupData;
  /** Keys (`rowKey`) of rows stored here that go. */
  readonly deletes: Readonly<Partial<Record<BackupTableName, readonly string[]>>>;
  /** Delete Markers to write. */
  readonly markers: readonly BackupDeleteMarkerRow[];
  readonly settings: readonly BackupSyncedSettingRow[];
  /** Whether anything above is not empty. */
  readonly changed: boolean;
  /** Everything as it is after the merge. */
  readonly data: BackupData;
  /** Rows that name something missing; merged as they are. */
  readonly missingLinks: number;
}

type TableRows = <R extends object>(
  table: BackupTableName,
  rows: (data: BackupData) => readonly R[],
) => readonly R[];

/** `BackupData` made table by table. */
function byTable(pick: TableRows): BackupData {
  return {
    books: pick('books', (data) => data.books),
    accounts: pick('accounts', (data) => data.accounts),
    synced_settings: pick('synced_settings', (data) => data.synced_settings),
    categories: pick('categories', (data) => data.categories),
    entries: pick('entries', (data) => data.entries),
    saved_titles: pick('saved_titles', (data) => data.saved_titles),
    recently_deleted: pick('recently_deleted', (data) => data.recently_deleted),
    delete_markers: pick('delete_markers', (data) => data.delete_markers),
    custom_currencies: pick('custom_currencies', (data) => data.custom_currencies),
    budgets: pick('budgets', (data) => data.budgets),
    budget_category_limits: pick('budget_category_limits', (data) => data.budget_category_limits),
    goals: pick('goals', (data) => data.goals),
    loans: pick('loans', (data) => data.loans),
    tax_rates: pick('tax_rates', (data) => data.tax_rates),
    saved_reports: pick('saved_reports', (data) => data.saved_reports),
    tax_filings: pick('tax_filings', (data) => data.tax_filings),
  };
}

/** Home and the Default Account are never removed; their markers are only kept. */
const isKept = (table: BackupTableName, key: string): boolean =>
  (table === 'books' && key === HOME_BOOK_ID) ||
  (table === 'accounts' && key === DEFAULT_ACCOUNT_ID);

/** The ids of every row that is half of this Transfer on any side. */
function halvesOf(sides: readonly Side[], group: string | null): string[] {
  if (group === null) return [];
  return sides.flatMap((side) => side.groups.get(group)?.rows.map((row) => row.id) ?? []);
}

function mergeTable<R extends object>(
  table: BackupTableName,
  rows: (data: BackupData) => readonly R[],
  sides: readonly Side[],
  markers: Markers,
  groupOf: (side: Side, row: R) => Candidate<R>['group'],
): R[] {
  const versions = new Map<string, Candidate<R>[]>();
  const stored = new Map<string, R>();
  sides.forEach((side, at) => {
    for (const row of rows(side.data)) {
      const key = rowKey(table, row);
      const list = versions.get(key) ?? [];
      list.push({ row, columns: side.columns[table], group: groupOf(side, row) });
      versions.set(key, list);
      if (at === 0) stored.set(key, row);
    }
  });
  return [...versions].flatMap(([key, candidates]) => {
    const winner = winnerOf(candidates);
    const row = filledFrom(winner, stored.get(key));
    if (isKept(table, key)) return [row];
    // A Transfer goes as one: the marker of either half counts for both.
    const halves = winner.group === null ? [] : halvesOf(sides, groupNameOf(row));
    const own = markers.newest(table, key);
    const removedAt = Math.max(own, ...halves.map((id) => markers.newest(table, id)));
    if (removedAt < stampOf(winner)) return [row];
    // Without its own marker a half would come back once the other half is gone from every side.
    if (own < stampOf(winner)) markers.mark(table, key, removedAt);
    return [];
  });
}

function groupNameOf(row: object): string | null {
  const name: unknown = Reflect.get(row, 'transfer_group');
  return typeof name === 'string' ? name : null;
}

/**
 * Merges this Device's data with the files of other Devices (ADR 0062). The newer row wins, a
 * Delete Marker at or after it removes it, and the order of the files does not matter.
 *
 * `autoMade`: the item keys (`transfer_group` for a Transfer half, else the id) of the Entries
 * that Auto-pay made here and that nobody has touched or uploaded since.
 */
export function mergeData(
  local: BackupData,
  incoming: readonly DeviceFile[],
  autoMade: ReadonlySet<string>,
): MergeResult {
  const sides: Side[] = [{ data: local, columns: columnsOf(local) }, ...incoming].map((file) => ({
    ...file,
    groups: transferGroups(file.data),
  }));
  const markers = collectMarkers(sides.map((side) => side.data));
  const merged = byTable((table, rows) =>
    table === 'delete_markers' || table === 'entries'
      ? []
      : mergeTable(table, rows, sides, markers, () => null),
  );
  const entries = new Map(
    mergeTable<BackupEntryRow>(
      'entries',
      (data) => data.entries,
      sides,
      markers,
      (side, row) =>
        row.transfer_group === null ? null : (side.groups.get(row.transfer_group) ?? null),
    ).map((row) => [row.id, row]),
  );
  const incomingData = incoming.map((file) => file.data);
  settleAutoPayments({ local, incoming: incomingData, autoMade, entries, markers });
  const data: BackupData = {
    ...merged,
    entries: [...entries.values()],
    delete_markers: markers.all(),
  };
  return changesFrom(local, data);
}

/** What writing `data` over `local` takes. */
function changesFrom(local: BackupData, data: BackupData): MergeResult {
  const different = byTable((table, rows) => {
    const before = new Map(rows(local).map((row) => [rowKey(table, row), row]));
    return rows(data).filter((row) => {
      const was = before.get(rowKey(table, row));
      return was === undefined || !sameRow(was, row);
    });
  });
  const deletes: Partial<Record<BackupTableName, string[]>> = {};
  for (const table of SYNCED_BACKUP_TABLES) {
    const after: readonly object[] = data[table];
    const before: readonly object[] = local[table];
    const kept = new Set(after.map((row) => rowKey(table, row)));
    const gone = before.map((row) => rowKey(table, row)).filter((key) => !kept.has(key));
    if (gone.length > 0) deletes[table] = gone;
  }
  const changed =
    Object.keys(deletes).length > 0 ||
    SYNCED_BACKUP_TABLES.some((table) => different[table].length > 0);
  return {
    upserts: { ...different, synced_settings: [], delete_markers: [] },
    deletes,
    markers: different.delete_markers,
    settings: different.synced_settings,
    changed,
    data,
    missingLinks: countMissingLinks(data),
  };
}
