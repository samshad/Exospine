export { NAME_REQUIRED_TEXT as NAME_ERROR } from '@/shared/lib/name-texts';
export const LOAD_FAILED_TEXT = 'Could not open the Book.';
export const DISCARD_TEXT = 'You have unsaved changes in this Book.';
export { SAVED_TEXT } from '@/shared/lib/common-texts';
export const EMPTY_TEXT = 'No business Books yet. Add one to keep business money apart from Home.';

export const editorTitle = (editing: boolean) => (editing ? 'Edit Book' : 'New Book');
export const clashText = (name: string) => `A Book called "${name}" already exists.`;
export const meansHomeText = (name: string) => `"${name}" means Home here. Choose another name.`;
export const saveFailedText = (name: string) => `Couldn't save ${name}. Nothing was changed.`;
export const archivedText = (name: string) => `${name} archived`;
export const unarchivedText = (name: string) => `${name} unarchived`;
export const archiveFailedText = (name: string) => `Couldn't archive ${name}. Nothing was changed.`;
export const unarchiveFailedText = (name: string) =>
  `Couldn't unarchive ${name}. Nothing was changed.`;
export const undoFailedText = (name: string) => `Couldn't undo. ${name} stays archived.`;

export const LOAD_FAILED_LIST_TEXT = 'Could not load your Books.';
