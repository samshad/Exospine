import { ENTRY_KINDS, ENTRY_STATUSES, isLoanKind } from '../entries/entry-facts';
import { jsonStringList } from '../json-string-list';
import { isWaitingInstallment } from '../loans/installment-changes';
import { oneOf } from '../one-of';
import type {
  BackupCategoryRow,
  BackupData,
  BackupEntryRow,
  BackupSavedTitleRow,
} from './backup-row-schemas';

export interface RepairedBackupData {
  readonly data: BackupData;
  /** Broken links cleared, moved or dropped; 0 for a healthy file. */
  readonly repairedCount: number;
}

interface Targets {
  /** Categories after their own repair. */
  readonly categories: ReadonlyMap<string, BackupCategoryRow>;
  readonly promoted: ReadonlySet<string>;
  readonly goals: ReadonlySet<string>;
  readonly loans: ReadonlySet<string>;
  readonly budgets: ReadonlySet<string>;
  readonly binnedCategories: ReadonlySet<string>;
  readonly binnedGoals: ReadonlySet<string>;
  readonly binnedLoans: ReadonlySet<string>;
  readonly expiredGoals: ReadonlySet<string>;
}

/** Neither in the file's own table nor in its Recently Deleted: a binned target keeps its link. */
function isMissing(
  id: string | null,
  live: { has(id: string): boolean },
  binned: ReadonlySet<string>,
): boolean {
  return id !== null && !live.has(id) && !binned.has(id);
}

function binnedIds(data: BackupData) {
  const categories = new Set<string>();
  const goals = new Set<string>();
  const loans = new Set<string>();
  for (const item of data.recently_deleted) {
    if (item.item_type === 'goal') goals.add(item.item_id);
    if (item.item_type === 'loan') loans.add(item.item_id);
    // Other item types list Categories too, without holding them.
    if (item.item_type !== 'category') continue;
    categories.add(item.item_id);
    for (const id of jsonStringList(item.category_ids)) categories.add(id);
  }
  return { binnedCategories: categories, binnedGoals: goals, binnedLoans: loans };
}

/** The pair that names a live Category: a main on its own, a Subcategory under its parent. */
function pairOf(category: BackupCategoryRow) {
  return category.parent_id === null
    ? { category_id: category.id, subcategory_id: null }
    : { category_id: category.parent_id, subcategory_id: category.id };
}

function repairEntryCategory(row: BackupEntryRow, targets: Targets): [BackupEntryRow, number] {
  const { categories, promoted, binnedCategories } = targets;
  const subId = row.subcategory_id;
  const sub = subId === null ? undefined : categories.get(subId);
  const subMissing = isMissing(subId, categories, binnedCategories);
  if (isMissing(row.category_id, categories, binnedCategories)) {
    if (sub) return [{ ...row, ...pairOf(sub) }, 1];
    return [{ ...row, category_id: null, subcategory_id: null }, subMissing ? 2 : 1];
  }
  if (sub && promoted.has(sub.id)) return [{ ...row, ...pairOf(sub) }, 1];
  if (subMissing) return [{ ...row, subcategory_id: null }, 1];
  return [row, 0];
}

function repairEntryGoal(row: BackupEntryRow, targets: Targets): [BackupEntryRow, number] {
  const goalId = row.goal_id;
  if (goalId === null || !isMissing(goalId, targets.goals, targets.binnedGoals)) return [row, 0];
  // An expired Goal leaves its links behind in a healthy file, so clearing one is not counted.
  return [{ ...row, goal_id: null }, targets.expiredGoals.has(goalId) ? 0 : 1];
}

function repairEntryLoan(row: BackupEntryRow, targets: Targets): [BackupEntryRow, number] {
  if (!isMissing(row.loan_id, targets.loans, targets.binnedLoans)) return [row, 0];
  const kind = oneOf(ENTRY_KINDS, row.kind);
  const status = oneOf(ENTRY_STATUSES, row.status);
  // Waiting Installments keep the link, which the lost-Loan notice is found by.
  if (kind !== null && status !== null && isWaitingInstallment({ kind, status })) return [row, 0];
  if (row.account_id === null || row.category_id === null) return [row, 0];
  const repaired = { ...row, loan_id: null, loan_interest_amount: null };
  return [kind !== null && isLoanKind(kind) ? { ...repaired, kind: 'standard' } : repaired, 1];
}

/** `null` when the Saved Title has no live Category left to fill in. */
function repairSavedTitle(
  row: BackupSavedTitleRow,
  targets: Targets,
): [BackupSavedTitleRow | null, number] {
  const { categories, promoted } = targets;
  const subId = row.subcategory_id;
  const sub = subId === null ? undefined : categories.get(subId);
  if (!categories.has(row.category_id)) {
    const pair = sub && pairOf(sub);
    return pair && categories.has(pair.category_id) ? [{ ...row, ...pair }, 1] : [null, 1];
  }
  if (sub && promoted.has(sub.id)) return [{ ...row, ...pairOf(sub) }, 1];
  if (subId !== null && !sub) return [{ ...row, subcategory_id: null }, 1];
  return [row, 0];
}

/**
 * Repairs the broken optional links of a Backup before it is restored. A Subcategory without its main
 * Category becomes a main one first, and carries its Entries and Saved Titles (ADR 0016).
 */
export function repairBackupLinks(data: BackupData): RepairedBackupData {
  let repairedCount = 0;
  const binned = binnedIds(data);

  const liveCategories = new Set(data.categories.map((row) => row.id));
  const promoted = new Set<string>();
  const categories = data.categories.map((row) => {
    if (!isMissing(row.parent_id, liveCategories, binned.binnedCategories)) return row;
    promoted.add(row.id);
    repairedCount += 1;
    return { ...row, parent_id: null };
  });

  const targets: Targets = {
    ...binned,
    categories: new Map(categories.map((row) => [row.id, row])),
    promoted,
    goals: new Set(data.goals.map((row) => row.id)),
    loans: new Set(data.loans.map((row) => row.id)),
    budgets: new Set(data.budgets.map((row) => row.id)),
    expiredGoals: new Set(
      data.delete_markers.filter((m) => m.table_name === 'goals').map((m) => m.row_id),
    ),
  };

  const entries = data.entries.map((original) => {
    let row = original;
    // The Loan repair comes last: it depends on whether a Category is left.
    for (const repair of [repairEntryCategory, repairEntryGoal, repairEntryLoan]) {
      const [next, count] = repair(row, targets);
      row = next;
      repairedCount += count;
    }
    return row;
  });

  const savedTitles = data.saved_titles.flatMap((original) => {
    const [row, count] = repairSavedTitle(original, targets);
    repairedCount += count;
    return row === null ? [] : [row];
  });

  const limits = data.budget_category_limits.filter((row) => targets.budgets.has(row.budget_id));
  repairedCount += data.budget_category_limits.length - limits.length;

  return {
    data: {
      ...data,
      categories,
      entries,
      saved_titles: savedTitles,
      budget_category_limits: limits,
    },
    repairedCount,
  };
}
