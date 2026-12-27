/** The Manage budgets texts (plan §6, §10) and the toasts built with a Budget's name; F-03 imports from here too. */
export const MANAGE_TITLE = 'Manage budgets';
export const MANAGE_SUBTITLE = 'Search, reorder, archive, or remove your budgets.';
export const ACTIVE_BUDGETS_TEXT = 'Active budgets';
export const DISPLAY_LABEL = 'Budget total display';
export const SEARCH_TEXT = 'Search budgets...';

export const noMatchText = (search: string) => `No budgets match "${search}"`;
export const archivedText = (name: string) => `${name} archived`;
export const restoredText = (name: string) => `${name} restored`;
export { movedToBinText as deletedText, saveFailedText } from '@/shared/lib/manage-row-texts';
export const deleteFailedText = (name: string) => `Could not delete "${name}"`;
