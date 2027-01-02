import type { BackupCategoryRow } from '../../snapshot/backup-row-schemas';
import { READY_MADE } from './list';

/** The values a ready-made Category is stored with. First run writes them, and `isAsShipped` knows them. */
export type ShippedRow = Pick<
  BackupCategoryRow,
  'id' | 'name' | 'kind' | 'parent_id' | 'icon' | 'sort_order'
>;

function shippedRows(): ShippedRow[] {
  const places = { expense: 0, income: 0 };
  return READY_MADE.flatMap(({ id, name, kind, icon, subs }) => [
    { id, name, kind, parent_id: null, icon, sort_order: places[kind]++ },
    ...subs.map((sub, place) => ({
      id: sub.id,
      name: sub.name,
      kind,
      parent_id: id,
      icon: null,
      sort_order: place,
    })),
  ]);
}

/** Each Category, followed by its Subcategories. */
export const SHIPPED_ROWS: readonly ShippedRow[] = shippedRows();
