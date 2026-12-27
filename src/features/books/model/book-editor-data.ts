import type { LoadStatus } from '@/shared/lib/load-status';
import type { ArchiveInsteadDialogData } from '@/shared/lib/archive-instead';
import type { EditorSessionControls } from '@/shared/hooks/use-editor-session';

import type { BookForm } from './book-form';

/** What the Book editor View draws and calls; the hook fills it in. */
export interface BookEditorData extends EditorSessionControls {
  readonly title: string;
  readonly loadFailed: boolean;
  readonly status: LoadStatus;
  readonly form: BookForm;
  readonly nameError: string | null;
  /** An existing Business Book can be archived or unarchived. */
  readonly archive: {
    readonly visible: boolean;
    readonly isArchived: boolean;
    readonly run: () => void;
  };
  /** An unused Business Book can be deleted at once; Home never shows it. */
  readonly remove: {
    readonly visible: boolean;
    readonly run: () => void;
  };
  readonly cantDelete: ArchiveInsteadDialogData;
  readonly change: (patch: Partial<BookForm>) => void;
  readonly save: () => void;
}
