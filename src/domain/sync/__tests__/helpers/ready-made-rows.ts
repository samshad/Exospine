/** Categories as the app ships them, and the check that plan §6 asks for after every join. */
import { STARTER_CATEGORIES } from '@/domain';

import { READY_MADE } from '../../../categories/ready-made/list';
import type { BackupCategoryRow, BackupData } from '../../../snapshot/backup-schema';
import { categoryRow } from './rows';

/** The 12 of a person from before, made at `at` and never touched. */
export const starterRows = (at = 100): BackupCategoryRow[] =>
  STARTER_CATEGORIES.map(({ id, name, kind, sortOrder }) =>
    categoryRow({ id, name, kind, sort_order: sortOrder, created_at: at, updated_at: at }),
  );

/** The 30 Categories and 242 Subcategories of a new person, made at `at` and never touched. */
export function readyMadeRows(at = 100): BackupCategoryRow[] {
  const stamps = { created_at: at, updated_at: at };
  const places = { expense: 0, income: 0 };
  return READY_MADE.flatMap(({ id, name, kind, icon, subs }) => [
    categoryRow({ id, name, kind, icon, sort_order: places[kind]++, ...stamps }),
    ...subs.map((sub, place) =>
      categoryRow({
        id: sub.id,
        name: sub.name,
        kind,
        parent_id: id,
        sort_order: place,
        ...stamps,
      }),
    ),
  ]);
}

interface Linked {
  readonly categories: readonly Pick<BackupCategoryRow, 'id' | 'parent_id'>[];
  readonly entries: readonly Pick<
    BackupData['entries'][number],
    'id' | 'category_id' | 'subcategory_id'
  >[];
  readonly saved_titles: readonly Pick<
    BackupData['saved_titles'][number],
    'id' | 'category_id' | 'subcategory_id'
  >[];
  readonly loans: readonly Pick<
    BackupData['loans'][number],
    'id' | 'counted_category_id' | 'interest_category_id'
  >[];
}

/**
 * Plan §6: the Category of each Entry, Saved Title and Loan is a main one that exists, and each
 * Subcategory named stands under the Category beside it. Every Subcategory stands under a main
 * Category. One line per fault; empty when all is sound.
 */
export function categoryFaults(data: Linked): string[] {
  const rows = new Map(data.categories.map((row) => [row.id, row]));
  const faults: string[] = [];
  for (const { id, parent_id } of data.categories) {
    if (parent_id === null) continue;
    const parent = rows.get(parent_id);
    if (!parent) faults.push(`category ${id}: ${parent_id} is gone`);
    else if (parent.parent_id !== null) faults.push(`category ${id}: third level`);
  }
  const check = (what: string, main: string | null, sub: string | null) => {
    if (main !== null) {
      const row = rows.get(main);
      if (!row) faults.push(`${what}: ${main} is gone`);
      else if (row.parent_id !== null) faults.push(`${what}: ${main} is not a main Category`);
    }
    if (sub !== null) {
      const row = rows.get(sub);
      if (!row) faults.push(`${what}: ${sub} is gone`);
      else if (row.parent_id !== main) faults.push(`${what}: ${sub} is not under ${String(main)}`);
    }
  };
  for (const row of data.entries) check(`entry ${row.id}`, row.category_id, row.subcategory_id);
  for (const row of data.saved_titles)
    check(`saved title ${row.id}`, row.category_id, row.subcategory_id);
  for (const row of data.loans) {
    check(`loan ${row.id}`, row.counted_category_id, null);
    check(`loan ${row.id} interest`, row.interest_category_id, null);
  }
  return faults;
}
