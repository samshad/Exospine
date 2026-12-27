import type { LoadStatus } from '@/shared/lib/load-status';
import type { EditorSessionControls } from '@/shared/hooks/use-editor-session';
import type { KeptState } from '@/shared/lib/kept-state';

import type { Category, CategoryId, FiledQuestion } from '@/domain';

import type { CategoryMergeData } from './category-merge-data';
import type { CategoryDeleteData } from './category-delete-data';
import type { CategoryForm } from './category-form';
import type { KindSwitchText } from './kind-switch-text';

/** Why a Kind switch cannot happen: a title, the reason and its one button. */
export type KindSwitchRefusal = Omit<FiledQuestion, 'confirm'>;

/** What the Category editor View draws and calls; the hook fills it in. */
export interface CategoryEditorData extends EditorSessionControls {
  readonly title: string;
  readonly editing: boolean;
  /** A new Category only: its form waits for a kept save. */
  readonly keptSave?: KeptState;
  readonly loadFailed: boolean;
  readonly status: LoadStatus;
  readonly form: CategoryForm;
  /** A saved main Category's Subcategories: shown in their held order, moved until Save. */
  readonly subcategories: {
    readonly visible: boolean;
    readonly canAdd: boolean;
    readonly parentId: CategoryId | null;
    readonly items: readonly Category[];
    readonly moveTo: (id: CategoryId, index: number) => void;
  };
  /** Opened from a parent: the Level choice is hidden. */
  readonly levelHidden: boolean;
  /** A Subcategory follows its parent's Kind. */
  readonly kindLocked: boolean;
  /** Saved Categories only: level moves, applied by Save. */
  readonly actions: {
    readonly visible: boolean;
    readonly canMakeMain: boolean;
    readonly canMakeSub: boolean;
    readonly subDisabled: boolean;
    readonly makeMain: () => void;
    readonly makeSub: () => void;
    readonly mergeLabel: string;
    readonly merge: () => void;
  };
  /** Category Merge: the target picker and the confirm. */
  readonly merge: CategoryMergeData;
  /** Archive / Unarchive of a saved Category: act at once and close the editor. */
  readonly archive: {
    readonly isArchived: boolean;
    readonly busy: boolean;
    readonly archive: () => void;
    readonly unarchive: () => void;
  };
  /** Delete of a saved Category (own button) and of Subcategory rows; a refusal opens its dialog. */
  readonly remove: CategoryDeleteData;
  /** Set while the Kind switch dialog waits for an answer, or its refusal for "OK"; never both. */
  readonly kindSwitch: {
    readonly text: KindSwitchText | null;
    readonly refusal: KindSwitchRefusal | null;
    readonly cancel: () => void;
    readonly confirm: () => void;
    /** Puts the focus back where Save was pressed. */
    readonly onCloseAutoFocus: (event: Event) => void;
  };
  readonly parentName: string | null;
  readonly parentChoices: readonly Category[];
  readonly parentPickerOpen: boolean;
  /** Blocks Save while set. */
  readonly note: string | null;
  readonly nameError: string | null;
  readonly change: (patch: Partial<CategoryForm>) => void;
  readonly chooseIcon: (name: string) => void;
  readonly openParentPicker: () => void;
  readonly closeParentPicker: () => void;
  readonly pickParent: (id: string) => void;
  readonly save: () => void;
}
