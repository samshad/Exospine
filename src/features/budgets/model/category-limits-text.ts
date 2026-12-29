import type { LimitMode } from '@/domain';

/** The Category limits texts (plan §6, §10 items 6, 7). */
export const LIMIT_MODE_LABEL = 'Amount / Percent';
export const LIMIT_MODES: readonly { value: LimitMode; label: string }[] = [
  { value: 'fixed', label: 'Amount' },
  { value: 'percentage', label: 'Percent' },
];
export const CONVERTING_TEXT = 'Converting limits';
export const ALLOCATED_BAR_LABEL = 'Allocated category limits';
export const NO_LIMIT_TEXT = 'No limit';
export const NO_SCOPE_TEXT = "No categories in this budget's scope.";
export { SUBCATEGORIES_TEXT } from '@/shared/lib/field-texts';
export const COLLAPSE_SUBCATEGORIES_TEXT = 'Collapse subcategories';
export const EXPAND_SUBCATEGORIES_TEXT = 'Expand subcategories';
export const OVER_PARENT_TEXT = 'Subcategory limits are over this limit';
export const LIMIT_DIALOG_TITLE = 'Category limit';
export const LIMIT_PERCENT_LABEL = 'Limit percent';
export const LIMIT_HINT = '0';
export const LIMIT_HELPER_TEXT = 'Enter 0 to remove this category limit.';
export const REMOVE_LIMIT_TEXT = 'Remove limit';
export const limitAmountLabel = (code: string): string => `Limit (${code})`;
export const allocatedText = (sum: string, target: string): string =>
  `Allocated \u00b7 ${sum} / ${target}`;
export const LIMITS_CONVERT_FAILED_TEXT = "Couldn't change the limits. Nothing was changed.";
export const limitRemovedText = (name: string): string => `${name} limit removed`;
