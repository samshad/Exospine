export const SWITCH_LABEL = 'Automatically Add Titles';
export const SWITCH_HINT = "Learn a title's Category each time you save an Entry.";
export const SEARCH_LABEL = 'Search titles';
export const EMPTY_TEXT = 'No Saved Titles yet.';
export const LOAD_FAILED_LIST_TEXT = 'Could not load your Saved Titles.';
export const SWITCH_FAILED_TEXT = "Couldn't save that change. Try again.";

export const noMatchText = (search: string) => `No titles match "${search.trim()}".`;

export const NEW_TITLE_HEADING = 'New Saved Title';
export const EDIT_TITLE_HEADING = 'Edit Saved Title';
export const PATTERN_ERROR = 'Enter a title.';
export const CATEGORY_ERROR = 'Choose a category.';
export const SUBCATEGORY_ERROR = 'This Subcategory no longer exists. Choose another.';
export const EDITOR_LOAD_FAILED_TEXT = 'Could not open the Saved Title.';
export const EDITOR_DISCARD_TEXT = 'You have unsaved changes in this Saved Title.';
export { SAVED_TEXT } from '@/shared/lib/common-texts';
export const DELETE_TITLE_HEADING = 'Delete Title?';
export const DELETE_TITLE_BODY = 'This title will be removed. It cannot be undone.';
export const DELETED_TEXT = 'Saved Title deleted';
export const DELETE_FAILED_TEXT = 'Could not delete Saved Title';
export const NO_SUBCATEGORY_TEXT = 'None';

export const editorHeading = (editing: boolean) =>
  editing ? EDIT_TITLE_HEADING : NEW_TITLE_HEADING;
export const duplicateText = (pattern: string) => `A Saved Title for "${pattern}" already exists`;
export const saveFailedText = (pattern: string) => `Couldn't save ${pattern}. Nothing was changed.`;
