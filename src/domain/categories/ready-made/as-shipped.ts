import type { BackupCategoryRow } from '../../snapshot/backup-row-schemas';
import { STARTER_CATEGORIES } from '../starter-categories';
import { READY_MADE } from './list';

/** What a shipped form says; colour and emoji are empty and it is not archived in all of them. */
type Form = Pick<BackupCategoryRow, 'name' | 'kind' | 'parent_id' | 'icon' | 'sort_order'>;

function shippedForms(): ReadonlyMap<string, readonly Form[]> {
  const forms = new Map<string, Form[]>();
  const add = (id: string, form: Form): void => {
    forms.set(id, [...(forms.get(id) ?? []), form]);
  };
  const places = { expense: 0, income: 0 };
  for (const { id, name, kind, icon, subs } of READY_MADE) {
    add(id, { name, kind, parent_id: null, icon, sort_order: places[kind]++ });
    subs.forEach((sub, place) => {
      add(sub.id, { name: sub.name, kind, parent_id: id, icon: null, sort_order: place });
    });
  }
  // The first form of the 12, as a first install stored it.
  for (const { id, name, kind, sortOrder } of STARTER_CATEGORIES) {
    add(id, { name, kind, parent_id: null, icon: null, sort_order: sortOrder });
  }
  return forms;
}

const FORMS = shippedForms();

/** True when the row is a ready-made Category exactly as one shipped form of it, never stamped since. */
export function isAsShipped(row: BackupCategoryRow): boolean {
  // One added from Suggested Categories can stand in its shipped place; only its later stamp shows a person added it.
  if (row.updated_at !== row.created_at) return false;
  if (row.colour !== null || row.emoji !== null || row.is_archived !== 0) return false;
  return (FORMS.get(row.id) ?? []).some(
    (form) =>
      row.name === form.name &&
      row.kind === form.kind &&
      row.parent_id === form.parent_id &&
      row.icon === form.icon &&
      row.sort_order === form.sort_order,
  );
}
