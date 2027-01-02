import { isAsShipped } from '../categories/ready-made/as-shipped';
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
  data: Partial<BackupData> & Pick<BackupData, 'categories'>,
  ignoreCategories: ReadonlySet<string> = new Set(),
): ReadonlySet<string> {
  const source = {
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

/** What a Category's deleted copy names, without what is inside it: that is no use of those ids. */
function namedOutsideCopy(item: BackupData['recently_deleted'][number]): readonly string[] {
  const listed = parsedJson(item.category_ids);
  const inside = new Set<unknown>([item.item_id, ...(Array.isArray(listed) ? listed : [])]);
  const named = namedCategories({ categories: [], recently_deleted: [item] });
  return [...named].filter((id) => !inside.has(id));
}

/**
 * The local ready-made Categories, as shipped in every source, that nothing in any source names: the
 * Large-deletion Brake leaves them out. Sources are this Device, every file and the merge result.
 * A Category's deleted copy names only what is outside it.
 */
export function unusedAsShipped(
  sources: readonly BackupData[],
  local: BackupData,
): ReadonlySet<string> {
  const unused = new Set(local.categories.filter(isAsShipped).map((row) => row.id));
  const unname = (data: Parameters<typeof namedCategories>[0]): void => {
    for (const id of namedCategories(data)) unused.delete(id);
  };
  // A live Category with a marker was deleted and put back by a person; restoring makes its two stamps equal again.
  for (const marker of local.delete_markers) {
    if (marker.table_name === 'categories') unused.delete(marker.row_id);
  }
  // All but Categories and their copies is read once; those two can free each other.
  for (const source of sources) {
    for (const row of source.categories) if (!isAsShipped(row)) unused.delete(row.id);
    const recently_deleted = source.recently_deleted.filter(
      (item) => item.item_type !== 'category',
    );
    unname({ ...source, categories: [], recently_deleted });
  }
  const copies = sources.flatMap((source) =>
    source.recently_deleted
      .filter((item) => item.item_type === 'category')
      .map((item) => ({ itemId: item.item_id, names: namedOutsideCopy(item) })),
  );
  let before: number;
  do {
    before = unused.size;
    for (const { categories } of sources) {
      unname({ categories: categories.filter((row) => !unused.has(row.id)) });
    }
    for (const { itemId, names } of copies) {
      if (!unused.has(itemId)) for (const id of names) unused.delete(id);
    }
  } while (unused.size < before);
  return unused;
}

/**
 * Built-in Categories and Subcategories that Drive does not have: used ones stay (stamped past any
 * Drive Delete Marker), changed unused ones stay as they are, and untouched unused ones go when
 * Drive has a marker for them or already has Categories. Subcategories are settled first so any
 * kept Subcategory keeps its parent Category, a person's own one too.
 */
export function settleStarters(local: BackupData, drive: readonly DeviceFile[]): BackupData {
  const markers = collectMarkers(drive.map((file) => file.data));
  const onDrive = new Set(drive.flatMap((file) => file.data.categories.map((row) => row.id)));
  const isCandidate = (row: BackupCategoryRow): boolean =>
    STARTER_IDS.has(row.id) && !onDrive.has(row.id);

  const subIds = new Set(
    local.categories.filter((row) => row.parent_id !== null).map((row) => row.id),
  );
  const used = new Set(namedCategories(local, subIds));
  const keptParents = new Set<string>();

  const stampAboveMarker = (row: BackupCategoryRow): BackupCategoryRow => {
    const deletedAt = markers.newest('categories', row.id);
    return deletedAt < 0 ? row : { ...row, updated_at: Math.max(row.updated_at, deletedAt + 1) };
  };

  const settleRow = (row: BackupCategoryRow): BackupCategoryRow | null => {
    if (!isCandidate(row)) {
      return !onDrive.has(row.id) && keptParents.has(row.id) ? stampAboveMarker(row) : row;
    }
    const isUsed = used.has(row.id);
    const changed = row.updated_at !== row.created_at;
    const deletedAt = markers.newest('categories', row.id);
    if (deletedAt >= 0) {
      if (isUsed) return stampAboveMarker(row);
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
      if (isCandidate(row)) keptParents.add(row.parent_id);
    }
  }

  const categories = local.categories.flatMap((row) => {
    const settled = row.parent_id !== null ? (settledSubs.get(row.id) ?? null) : settleRow(row);
    return settled === null ? [] : [settled];
  });
  return { ...local, categories };
}
