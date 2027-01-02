import { oneOf } from '../one-of';
import { ITEM_TYPES, type ItemType } from '../recently-deleted/item';
import { paymentIdOf } from '../schedule/next-id';
import type { BackupData, BackupEntryRow } from '../snapshot/backup-row-schemas';
import type { BackupTableName } from '../snapshot/backup-schema';
import { keptUsed, type NamedFile } from './currency-merge';
import { derivedInstallmentId } from './derived-ids';
import { collectMarkers, type Markers } from './markers';
import { changesFrom, type MergeResult } from './merge';
import { rowKey } from './merge-row';
import { unusedAsShipped } from './starter-categories';

/** The 11 kinds the brake counts (02 §5.3.10); a Transfer counts as its two Entry rows. */
const BRAKE_TABLES = [
  'books',
  'accounts',
  'categories',
  'entries',
  'budgets',
  'goals',
  'loans',
  'tax_rates',
  'tax_filings',
  'saved_titles',
  'saved_reports',
] as const;
type BrakeTable = (typeof BRAKE_TABLES)[number];

/** The table of what each kind of Recently Deleted item holds. */
const ITEM_TABLES: Readonly<Record<ItemType, BrakeTable>> = {
  entry: 'entries',
  transfer: 'entries',
  account: 'accounts',
  category: 'categories',
  book: 'books',
  budget: 'budgets',
  goal: 'goals',
  loan: 'loans',
  'tax-rate': 'tax_rates',
  'saved-report': 'saved_reports',
  'tax-filing': 'tax_filings',
};

/**
 * The keys of the live items a merge would remove. An Installment that became its payment, or
 * the other way round, is not one: keeping it would record one payment twice.
 */
function goingKeys(table: BrakeTable, plan: MergeResult): ReadonlySet<string> {
  const keys = plan.deletes[table] ?? [];
  if (table !== 'entries') return new Set(keys);
  const after = new Set(plan.data.entries.map((row) => row.id));
  return new Set(
    keys.filter((id) => {
      const payment = paymentIdOf(id);
      const installment = derivedInstallmentId(id);
      return (
        !(payment !== null && after.has(payment)) &&
        !(installment !== null && after.has(installment))
      );
    }),
  );
}

export interface Brake {
  readonly count: number;
  /** The Device whose file has the most of the markers of those items. */
  readonly device: string;
}

/**
 * Stops a merge that removes more than 20 items, or 5 or more that are over 10% of them. Unused
 * ready-made Categories as shipped count on neither side (ready-made Categories, R37).
 */
export function checkBrake(
  local: BackupData,
  plan: MergeResult,
  files: readonly NamedFile[],
): Brake | null {
  const going = new Map<string, ReadonlySet<string>>(
    BRAKE_TABLES.map((table) => [table, goingKeys(table, plan)]),
  );
  const total = BRAKE_TABLES.reduce((sum, table) => sum + (going.get(table)?.size ?? 0), 0);
  // Leaving out only makes the count smaller, so a normal Sync reads nothing more.
  if (total < 5) return null;
  const unused = unusedAsShipped([local, ...files.map((file) => file.data), plan.data], local);
  const categories = [...(going.get('categories') ?? [])];
  const counted = new Set(categories.filter((id) => !unused.has(id)));
  going.set('categories', counted);
  const count = total - (categories.length - counted.size);
  const live = BRAKE_TABLES.reduce((sum, table) => sum + local[table].length, 0) - unused.size;
  if (count <= 20 && !(count >= 5 && count * 10 > live)) return null;
  const marked = files.map((file) => ({
    device: file.device,
    markers: new Set(
      file.data.delete_markers
        .filter((marker) => going.get(marker.table_name)?.has(marker.row_id))
        .map((marker) => `${marker.table_name}\n${marker.row_id}`),
    ).size,
  }));
  marked.sort((a, b) => b.markers - a.markers || (a.device < b.device ? -1 : 1));
  return { count, device: marked[0]?.device ?? '' };
}

type Stamped<R> = R & { readonly updated_at: number };

/** Each row 1 ms after its marker. */
function above<R extends { readonly updated_at: number }>(
  table: BackupTableName,
  rows: readonly Stamped<R>[],
  markers: Markers,
): Stamped<R>[] {
  return rows.map((row) => ({
    ...row,
    updated_at: Math.max(row.updated_at, markers.newest(table, rowKey(table, row)) + 1),
  }));
}

/** Both halves of a Transfer, stamped alike: the marker of either half counts for both. */
function keptEntries(
  local: BackupData,
  plan: MergeResult,
  markers: Markers,
): readonly BackupEntryRow[] {
  const going = goingKeys('entries', plan);
  const groups = new Set(
    local.entries.flatMap((row) => (going.has(row.id) ? (row.transfer_group ?? []) : [])),
  );
  const kept = local.entries.filter(
    (row) => going.has(row.id) || (row.transfer_group !== null && groups.has(row.transfer_group)),
  );
  const merged = new Map(plan.data.entries.map((row) => [row.id, row]));
  const stamps = new Map<string, number>();
  for (const row of kept) {
    const item = row.transfer_group ?? row.id;
    const after = Math.max(markers.newest('entries', row.id), merged.get(row.id)?.updated_at ?? -1);
    stamps.set(item, Math.max(stamps.get(item) ?? 0, row.updated_at, after + 1));
  }
  return kept.map((row) => ({
    ...row,
    updated_at: stamps.get(row.transfer_group ?? row.id) ?? row.updated_at,
  }));
}

/** The rows of `after`, with those of `back` in the place of the same key. */
function put<R extends object>(
  table: BackupTableName,
  after: readonly R[],
  back: readonly R[],
): R[] {
  const keys = new Set(back.map((row) => rowKey(table, row)));
  return [...after.filter((row) => !keys.has(rowKey(table, row))), ...back];
}

/** The ids a deleted item stands for: the Entry rows it holds, or its own item. */
function heldIds(item: BackupData['recently_deleted'][number]): readonly string[] {
  if (item.item_type !== 'entry' && item.item_type !== 'transfer') return [item.item_id];
  let payload: unknown;
  try {
    payload = JSON.parse(item.rows_json);
  } catch {
    return [item.item_id];
  }
  const rows: unknown =
    typeof payload === 'object' && payload !== null ? Reflect.get(payload, 'rows') : null;
  if (!Array.isArray(rows)) return [item.item_id];
  return rows.map((row: unknown) =>
    typeof row === 'object' && row !== null ? String(Reflect.get(row, 'id')) : '',
  );
}

/**
 * "Keep them": the items the merge would remove stay, stamped past their markers so that they
 * stay on every Device, and their deleted copies go. A Custom Currency that the kept items use
 * stays with them; all else is as `plan` has it.
 */
export function keepItems(local: BackupData, plan: MergeResult): MergeResult {
  const markers = collectMarkers([plan.data]);
  const back = <T extends Exclude<BrakeTable, 'entries'>>(table: T): BackupData[T] => {
    const going = goingKeys(table, plan);
    const rows: BackupData[Exclude<BrakeTable, 'entries'>][number][] = local[table].filter((row) =>
      going.has(row.id),
    );
    return put<(typeof rows)[number]>(
      table,
      plan.data[table],
      above(table, rows, markers),
    ) as BackupData[T];
  };
  const entries = keptEntries(local, plan, markers);
  const kept = new Map<BrakeTable, ReadonlySet<string>>(
    BRAKE_TABLES.map((table) => [table, goingKeys(table, plan)]),
  );
  // A Category Limit goes with its Budget or Category, so it stays with it.
  const goneLimits = new Set(plan.deletes.budget_category_limits ?? []);
  const limits = local.budget_category_limits.filter(
    (row) =>
      goneLimits.has(rowKey('budget_category_limits', row)) &&
      (kept.get('budgets')?.has(row.budget_id) === true ||
        kept.get('categories')?.has(row.category_id) === true),
  );
  const copies = plan.data.recently_deleted.filter((item) => {
    const type = oneOf(ITEM_TYPES, item.item_type);
    return type !== null && heldIds(item).some((id) => kept.get(ITEM_TABLES[type])?.has(id));
  });
  for (const copy of copies) markers.mark('recently_deleted', copy.id, copy.updated_at + 1);
  const gone = new Set(copies.map((copy) => copy.id));
  const data: BackupData = {
    ...plan.data,
    books: back('books'),
    accounts: back('accounts'),
    categories: back('categories'),
    entries: put('entries', plan.data.entries, entries),
    budgets: back('budgets'),
    budget_category_limits: put(
      'budget_category_limits',
      plan.data.budget_category_limits,
      above('budget_category_limits', limits, markers),
    ),
    goals: back('goals'),
    loans: back('loans'),
    tax_rates: back('tax_rates'),
    tax_filings: back('tax_filings'),
    saved_titles: back('saved_titles'),
    saved_reports: back('saved_reports'),
    recently_deleted: plan.data.recently_deleted.filter((item) => !gone.has(item.id)),
    delete_markers: markers.all(),
  };
  const currencies = keptUsed(data, [{ data: local }]);
  return changesFrom(local, { ...data, custom_currencies: currencies });
}
