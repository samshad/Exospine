import {
  BUDGETS_USAGE_LABEL,
  DELETED_ITEMS_USAGE_LABEL,
  ENTRIES_USAGE_LABEL,
  LOANS_USAGE_LABEL,
  usageMessage,
  type UsageLabel,
} from '../usage-message';
import type { CategoryUsage } from './category-guards';

type CategoryUsageKey = 'subcategories' | 'entries' | 'budgets' | 'loans' | 'deletedItems';

/** In the order the message lists them (03 §2.4.4); Subcategories come first. */
export const CATEGORY_USAGE_LABELS: readonly UsageLabel<CategoryUsageKey>[] = [
  { check: 'subcategories', singular: 'subcategory', plural: 'subcategories' },
  ENTRIES_USAGE_LABEL,
  BUDGETS_USAGE_LABEL,
  LOANS_USAGE_LABEL,
  DELETED_ITEMS_USAGE_LABEL,
];

/** `'2 subcategories and 12 entries use it.'`; nothing using it gives ''. */
export function categoryCantDeleteMessage(usage: CategoryUsage, subcategoryCount: number): string {
  return usageMessage({ ...usage, subcategories: subcategoryCount }, CATEGORY_USAGE_LABELS);
}
