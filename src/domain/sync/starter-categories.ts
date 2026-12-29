import { STARTER_CATEGORIES } from '../categories/starter-categories';
import type { BackupData } from '../snapshot/backup-row-schemas';
import type { DeviceFile } from './device-file';
import { mapFields, mapJsonFields, parsedJson } from './json-fields';
import { collectMarkers } from './markers';

export const STARTER_IDS: ReadonlySet<string> = new Set(STARTER_CATEGORIES.map((c) => c.id));

/** Every field that names a Category, in a row, a filter or a copy, however it is spelled. */
const CATEGORY_FIELD = /(categor[a-z]*|parent)_?ids?$/i;

/** The Category ids that anything here names, in Recently Deleted and in JSON lists too. */
function namedCategories(data: BackupData): ReadonlySet<string> {
  const named = new Set<string>();
  const collect = (key: string, field: unknown): undefined => {
    if ((key === 'filter' || key === 'rows_json') && typeof field === 'string') {
      mapJsonFields(field, collect);
    }
    if (!CATEGORY_FIELD.test(key)) return;
    const value = typeof field === 'string' ? (parsedJson(field) ?? field) : field;
    for (const id of Array.isArray(value) ? value : [value]) {
      if (typeof id === 'string') named.add(id);
    }
  };
  mapFields(data, collect);
  return named;
}

/**
 * A Starter Category that Drive deleted (a marker and no row) and this Device still has: it stays,
 * past the marker, when something here names it, and goes when nothing does and it is as made.
 */
export function settleStarters(local: BackupData, drive: readonly DeviceFile[]): BackupData {
  const markers = collectMarkers(drive.map((file) => file.data));
  const onDrive = new Set(drive.flatMap((file) => file.data.categories.map((row) => row.id)));
  const named = namedCategories(local);
  const categories = local.categories.flatMap((row) => {
    const deletedAt = markers.newest('categories', row.id);
    if (!STARTER_IDS.has(row.id) || onDrive.has(row.id) || deletedAt < 0) return [row];
    if (named.has(row.id)) {
      return [{ ...row, updated_at: Math.max(row.updated_at, deletedAt + 1) }];
    }
    return row.created_at === row.updated_at ? [] : [row];
  });
  return { ...local, categories };
}
