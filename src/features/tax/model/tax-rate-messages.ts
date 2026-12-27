export { NAME_REQUIRED_TEXT } from '@/shared/lib/name-texts';

export const LABEL_REQUIRED_TEXT = 'Enter a label.';
export const LOAD_FAILED_TEXT = 'Could not open the Tax Rate.';
export const DISCARD_TEXT = 'You have unsaved changes in this Tax Rate.';
export const EMPTY_TEXT = 'No Tax Rates yet. Add the rate you charge or pay.';
export const LOAD_FAILED_LIST_TEXT = 'Could not load your Tax Rates.';
export const LIST_LABEL = 'Tax Rates';
export const ADD_LABEL = 'Add Tax Rate';
export const DEFAULT_BADGE = 'Default';

export const editorTitle = (editing: boolean) => (editing ? 'Edit Tax Rate' : ADD_LABEL);
export const clashText = (name: string) => `A Tax Rate called "${name}" already exists.`;
export const saveFailedText = (name: string) => `Couldn't save ${name}. Nothing was changed.`;
export const archivedText = (name: string) => `${name} archived`;
export const unarchivedText = (name: string) => `${name} unarchived`;
export const unarchiveFailedText = (name: string) =>
  `Couldn't unarchive ${name}. Nothing was changed.`;
export const ARCHIVED_DEFAULT_CAPTION = 'Unarchive this rate to make it the default.';
