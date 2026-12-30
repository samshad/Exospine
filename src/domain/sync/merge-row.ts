import type { BackupData, BackupEntryRow } from '../snapshot/backup-row-schemas';
import { type BackupTableName, canonicalizeBackupData } from '../snapshot/backup-schema';
import type { DeviceFile } from './device-file';

const fieldOf = (row: object, name: string): unknown => Reflect.get(row, name);

/** What names a row across Devices, and in its Delete Marker. */
export function rowKey(table: BackupTableName, row: object): string {
  if (table === 'synced_settings') return String(fieldOf(row, 'key'));
  if (table === 'budget_category_limits') {
    return `${String(fieldOf(row, 'budget_id'))}:${String(fieldOf(row, 'category_id'))}`;
  }
  return String(fieldOf(row, 'id'));
}

export function updatedAt(row: object): number {
  return Number(fieldOf(row, 'updated_at'));
}

export const sameRow = (a: object, b: object): boolean =>
  canonicalizeBackupData(a) === canonicalizeBackupData(b);

const only = (row: object, columns: ReadonlySet<string>): object =>
  Object.fromEntries(Object.entries(row).filter(([column]) => columns.has(column)));

/** The halves of each Transfer on one side, in id order, and their newest stamp. */
export interface Group {
  readonly rows: readonly BackupEntryRow[];
  readonly stamp: number;
}

export function transferGroups(data: BackupData): ReadonlyMap<string, Group> {
  const groups = new Map<string, Group>();
  for (const row of [...data.entries].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (row.transfer_group === null) continue;
    const group = groups.get(row.transfer_group);
    groups.set(row.transfer_group, {
      rows: [...(group?.rows ?? []), row],
      stamp: Math.max(group?.stamp ?? 0, row.updated_at),
    });
  }
  return groups;
}

/** One side's version of a row. */
export interface Candidate<R> {
  readonly row: R;
  readonly columns: ReadonlySet<string>;
  /** Its Transfer on that side; null for any other row. */
  readonly group: Group | null;
}

export const stampOf = <R extends object>({ row, group }: Candidate<R>): number =>
  group === null ? updatedAt(row) : group.stamp;

/**
 * The newer stamp wins. On a tie the larger canonical text over the columns every tied version
 * has (the whole Transfer's text when all are in one), then the one that has more columns, then
 * the larger whole text: so the order of the sides never matters.
 */
export function winnerOf<R extends object>(candidates: readonly Candidate<R>[]): Candidate<R> {
  const stamp = Math.max(...candidates.map(stampOf));
  const tied = candidates.filter((candidate) => stampOf(candidate) === stamp);
  const shared = new Set(
    [...(tied[0]?.columns ?? [])].filter((column) => tied.every((c) => c.columns.has(column))),
  );
  const asGroups = tied.every((candidate) => candidate.group !== null);
  const text = ({ row, group }: Candidate<R>, columns: ReadonlySet<string>): string =>
    canonicalizeBackupData(
      asGroups && group !== null
        ? group.rows.map((half) => only(half, columns))
        : only(row, columns),
    );
  const keyed = tied.map((candidate) => ({
    candidate,
    shared: text(candidate, shared),
    count: candidate.columns.size,
    whole: text(candidate, candidate.columns),
  }));
  keyed.sort((a, b) => {
    if (a.shared !== b.shared) return a.shared > b.shared ? -1 : 1;
    if (a.count !== b.count) return b.count - a.count;
    return a.whole > b.whole ? -1 : a.whole < b.whole ? 1 : 0;
  });
  const winner = keyed[0];
  if (winner === undefined) throw new Error('A row has no version to choose from');
  return winner.candidate;
}

/** Each row's versions from every side, and the one stored here. */
export function versionsOf<R extends object>(
  table: BackupTableName,
  rows: (data: BackupData) => readonly R[],
  sides: readonly Side[],
  groupOf: (side: Side, row: R) => Group | null,
): ReadonlyMap<string, { candidates: Candidate<R>[]; stored: R | undefined }> {
  const versions = new Map<string, { candidates: Candidate<R>[]; stored: R | undefined }>();
  sides.forEach((side, at) => {
    for (const row of rows(side.data)) {
      const key = rowKey(table, row);
      const known = versions.get(key) ?? { candidates: [], stored: at === 0 ? row : undefined };
      known.candidates.push({ row, columns: side.columns[table], group: groupOf(side, row) });
      versions.set(key, known);
    }
  });
  return versions;
}

/** The winner, with each column its file lacks taken from the row stored here. */
export function filledFrom<R extends object>(winner: Candidate<R>, stored: R | undefined): R {
  if (stored === undefined) return winner.row;
  const kept = Object.entries(stored).filter(([column]) => !winner.columns.has(column));
  return kept.length === 0 ? winner.row : { ...winner.row, ...Object.fromEntries(kept) };
}

/** One side of a merge: this Device first, then each file. */
export interface Side extends DeviceFile {
  readonly groups: ReadonlyMap<string, Group>;
}
