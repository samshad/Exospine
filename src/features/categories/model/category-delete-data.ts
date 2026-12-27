import type { ArchiveInsteadDialogData } from '@/shared/lib/archive-instead';
import type { Category } from '@/domain';

/** What the editor's Delete button and the Subcategory row icons call. */
export interface CategoryDeleteData {
  /** Delete button: saved (edit) editors only. */
  readonly visible: boolean;
  readonly busy: boolean;
  /** The editor's own Category: closes the editor on success. */
  readonly run: () => void;
  /** A Subcategory row: leaves the parent editor open. */
  readonly runRow: (sub: Category) => void;
  /** The refused-delete dialog: counts text and, if the item is live, "Archive instead". */
  readonly dialog: ArchiveInsteadDialogData;
}
