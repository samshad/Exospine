/** The texts every merge (Account, Category) shares. */
export const MERGE_IRREVERSIBLE_TEXT = "This can't be undone.";

export function mergePickerTitle(sourceName: string): string {
  return `Merge "${sourceName}" into`;
}

export function mergeConfirmTitle(targetName: string): string {
  return `Merge into "${targetName}"?`;
}

export function mergedToastText(targetName: string): string {
  return `Merged into ${targetName}`;
}

/** The "Merge into…" action label of a "Can't delete" dialog (03 §2.4.4). */
export const MERGE_INTO_LABEL = 'Merge into…';

/** The confirm body: `Every entry on Cash moves to Bank, and Cash is removed.` (`in` for a Category). */
export function mergeConfirmBodyText(
  preposition: 'on' | 'in',
  sourceName: string,
  targetName: string,
): string {
  return `Every entry ${preposition} ${sourceName} moves to ${targetName}, and ${sourceName} is removed.`;
}
