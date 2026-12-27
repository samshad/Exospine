/** The "Can't delete" dialog of a Book or Category that something still uses. */
export interface ArchiveInsteadDialogData {
  readonly open: boolean;
  readonly title: string;
  readonly message: string;
  /** False for an already archived item: the dialog then has Cancel only. */
  readonly canArchiveInstead: boolean;
  readonly onClose: () => void;
  readonly onArchiveInstead: () => void;
  /** Set by a caller that offers "Merge into…" (Categories); Books leave it out. */
  readonly onMergeInto?: () => void;
}

/**
 * The dialog data of a refused Delete: `shown` is null while nothing is refused. "Archive instead"
 * closes the dialog first, then runs `archiveInstead`.
 */
export function archiveInsteadDialog(
  shown: Pick<ArchiveInsteadDialogData, 'title' | 'message' | 'canArchiveInstead'> | null,
  close: () => void,
  archiveInstead: () => void,
): ArchiveInsteadDialogData {
  return {
    open: shown !== null,
    title: shown?.title ?? '',
    message: shown?.message ?? '',
    canArchiveInstead: shown?.canArchiveInstead ?? false,
    onClose: close,
    onArchiveInstead: () => {
      close();
      archiveInstead();
    },
  };
}
