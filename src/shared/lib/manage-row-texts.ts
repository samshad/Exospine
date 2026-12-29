// Texts of the Budget and Goal Manage rows. Kept apart from common-texts so only those lazy
// pages carry them, not the main chunk.

/** The button that brings an archived item back. */
export const UNARCHIVE_TEXT = 'Unarchive';
/** The button that archives an item. */
export const ARCHIVE_TEXT = 'Archive';
/** The button that un-archives a Budget or Goal; not the Backup Restore. */
export const RESTORE_ARCHIVED_TEXT = 'Restore';

/** The drag handle's label of a Manage row. */
export const reorderHandleText = (name: string) => `Reorder ${name}`;
/** Toast when Archive was refused or failed. */
export const archiveFailedText = (name: string) => `Couldn't archive ${name}. Nothing was changed.`;
/** Toast when Unarchive (Restore) was refused or failed. */
export const unarchiveFailedText = (name: string) =>
  `Couldn't restore ${name}. Nothing was changed.`;
/** Toast after a row moved to Recently Deleted. */
export const movedToBinText = (name: string) => `Moved "${name}" to Recently Deleted`;
/** Toast when a save failed or was refused. */
export const saveFailedText = (name: string) => `Couldn't save ${name}. Nothing was changed.`;
/** Toast when the Undo of an Archive failed. */
export const undoArchiveFailedText = (name: string) => `Couldn't undo. ${name} stays archived.`;
