import type { BackupData, BackupDeleteMarkerRow } from '../snapshot/backup-row-schemas';
import { type BackupTableName, canonicalizeBackupData } from '../snapshot/backup-schema';

/** The id of the marker a merge makes: the same on every Device that makes it. */
const mergeMarkerId = (table: string, rowId: string): string => `sync:${table}:${rowId}`;

/** Every Delete Marker of a merge. None is ever removed. */
export interface Markers {
  /** The newest `deleted_at` for this row; -1 when it has no marker. */
  readonly newest: (table: string, rowId: string) => number;
  /** As `newest`, over the markers that a person, a payment or Auto-pay wrote. */
  readonly newestWritten: (table: string, rowId: string) => number;
  /** The `deleted_at` of the marker that a merge made for this row; -1 when there is none. */
  readonly mergeMade: (table: string, rowId: string) => number;
  readonly add: (marker: BackupDeleteMarkerRow) => void;
  /** A marker the merge makes itself. Its id is the same on every Device that makes it. */
  readonly mark: (table: BackupTableName, rowId: string, deletedAt: number) => void;
  readonly all: () => BackupDeleteMarkerRow[];
}

export function collectMarkers(sides: readonly BackupData[]): Markers {
  const byId = new Map<string, BackupDeleteMarkerRow>();
  const byRow = new Map<string, number>();
  const written = new Map<string, number>();
  const target = (table: string, rowId: string): string => `${table}\n${rowId}`;
  const newest = (table: string, rowId: string): number => byRow.get(target(table, rowId)) ?? -1;
  const add = (marker: BackupDeleteMarkerRow): void => {
    const known = byId.get(marker.id);
    const newer =
      known === undefined ||
      marker.deleted_at > known.deleted_at ||
      (marker.deleted_at === known.deleted_at &&
        canonicalizeBackupData(marker) > canonicalizeBackupData(known));
    if (newer) byId.set(marker.id, marker);
    const { table_name: table, row_id: rowId, deleted_at: at } = marker;
    byRow.set(target(table, rowId), Math.max(newest(table, rowId), at));
    if (marker.id === mergeMarkerId(table, rowId)) return;
    written.set(target(table, rowId), Math.max(written.get(target(table, rowId)) ?? -1, at));
  };
  for (const side of sides) side.delete_markers.forEach(add);
  return {
    newest,
    newestWritten: (table, rowId) => written.get(target(table, rowId)) ?? -1,
    mergeMade: (table, rowId) => byId.get(mergeMarkerId(table, rowId))?.deleted_at ?? -1,
    add,
    mark: (table, rowId, deletedAt) => {
      add({
        id: mergeMarkerId(table, rowId),
        table_name: table,
        row_id: rowId,
        deleted_at: deletedAt,
        created_at: deletedAt,
        updated_at: deletedAt,
      });
    },
    all: () => [...byId.values()],
  };
}
