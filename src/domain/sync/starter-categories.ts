import { READY_MADE } from '../categories/ready-made/list';
import type { BackupCategoryRow, BackupData } from '../snapshot/backup-row-schemas';
import type { DeviceFile } from './device-file';
import { mapFields, mapJsonFields, parsedJson } from './json-fields';
import { collectMarkers } from './markers';

/** Every built-in Category and Subcategory id from the ready-made list (includes the original 12). */
export const STARTER_IDS: ReadonlySet<string> = new Set(
  READY_MADE.flatMap((category) => [category.id, ...category.subs.map((sub) => sub.id)]),
);

/** Every field that names a Category, in a row, a filter or a copy, however it is spelled. */
const CATEGORY_FIELD = /(categor[a-z]*|parent)_?ids?$/i;

/**
 * The Category ids that anything here names, in Recently Deleted and in JSON lists too.
 * Rows in `categories` whose id is in `ignoreCategories` are skipped so their `parent_id` does not
 * count as a use.
 */
export function namedCategories(
  data: BackupData,
  ignoreCategories?: ReadonlySet<string>,
): ReadonlySet<string> {
  const source =
    ignoreCategories === undefined || ignoreCategories.size === 0
      ? data
      : {
          ...data,
          categories: data.categories.filter((row) => !ignoreCategories.has(row.id)),
        };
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
  mapFields(source, collect);
  return named;
}

/**
 * Built-in Categories and Subcategories that Drive does not have: used ones stay (stamped past any
 * Drive Delete Marker), changed unused ones stay as they are, and untouched unused ones go when
 * Drive has a marker for them or already has Categories. Subcategories are settled first so any
 * kept Subcategory keeps its parent Category.
 */
export function settleStarters(local: BackupData, drive: readonly DeviceFile[]): BackupData {
  const markers = collectMarkers(drive.map((file) => file.data));
  const onDrive = new Set(drive.flatMap((file) => file.data.categories.map((row) => row.id)));
  const isCandidate = (row: BackupCategoryRow): boolean =>
    STARTER_IDS.has(row.id) && !onDrive.has(row.id);

  const candidateSubs = new Set(
    local.categories
      .filter((row) => row.parent_id !== null && isCandidate(row))
      .map((row) => row.id),
  );
  const used = new Set(namedCategories(local, candidateSubs));

  const settleRow = (row: BackupCategoryRow): BackupCategoryRow | null => {
    if (!isCandidate(row)) return row;
    const isUsed = used.has(row.id);
    const changed = row.updated_at !== row.created_at;
    const deletedAt = markers.newest('categories', row.id);
    if (deletedAt >= 0) {
      if (isUsed) return { ...row, updated_at: Math.max(row.updated_at, deletedAt + 1) };
      return changed ? row : null;
    }
    if (onDrive.size > 0 && !isUsed && !changed) return null;
    return row;
  };

  // Decide Subcategories first so any kept Subcategory keeps its parent Category.
  const settledSubs = new Map<string, BackupCategoryRow | null>();
  for (const row of local.categories) {
    if (row.parent_id === null) continue;
    const settled = settleRow(row);
    settledSubs.set(row.id, settled);
    const subDeletedAt = markers.newest('categories', row.id);
    if (settled !== null && (subDeletedAt < 0 || settled.updated_at > subDeletedAt)) {
      used.add(row.parent_id);
    }
  }

  const categories = local.categories.flatMap((row) => {
    const settled = row.parent_id !== null ? (settledSubs.get(row.id) ?? null) : settleRow(row);
    return settled === null ? [] : [settled];
  });
  return { ...local, categories };
}
