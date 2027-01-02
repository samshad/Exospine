import type { LoadStatus } from '@/shared/lib/load-status';
import type { EditorSessionControls } from '@/shared/hooks/use-editor-session';
import type { Category, CategoryId } from '@/domain';

import type { FormErrors, SavedTitleForm } from './saved-title-form';

/** The Saved Title Delete button and its "Delete Title?" confirm. */
export interface SavedTitleRemove {
  /** Edit only: a new Saved Title has nothing to delete. */
  readonly visible: boolean;
  readonly confirmOpen: boolean;
  readonly busy: boolean;
  readonly open: () => void;
  readonly closeConfirm: () => void;
  readonly run: () => void;
}

/** What the Saved Title editor View draws and calls; the hook fills it in. */
export interface SavedTitleEditorData extends EditorSessionControls {
  readonly title: string;
  readonly loadFailed: boolean;
  readonly status: LoadStatus;
  readonly form: SavedTitleForm;
  readonly errors: FormErrors;
  readonly categories: readonly Category[];
  /** What the Category dropdown and the search leave out. */
  readonly hidden: ReadonlySet<CategoryId>;
  readonly change: (patch: Partial<SavedTitleForm>) => void;
  /** Called when the person follows "Edit it": that leave needs no discard prompt. */
  readonly followDuplicate: () => void;
  readonly save: () => void;
  readonly remove: SavedTitleRemove;
}
