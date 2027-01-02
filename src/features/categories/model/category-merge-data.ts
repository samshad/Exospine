import type { Category } from '@/domain';

import type { MergeTargetChoice } from './category-merge';

/** What the Category editor's merge dialogs draw and call; the hook fills it in. */
export interface CategoryMergeData {
  readonly picker: {
    readonly open: boolean;
    readonly title: string;
    readonly emptyText: string;
    readonly options: readonly MergeTargetChoice[];
    /** What a long list of them is searched in. */
    readonly searchIn: readonly Category[];
  };
  readonly confirm: {
    readonly open: boolean;
    readonly title: string;
    readonly body: string;
    readonly lines: readonly string[];
    /** False until the counts the dialog states have loaded. */
    readonly ready: boolean;
  };
  readonly merging: boolean;
  readonly pick: (target: Category) => void;
  readonly closePicker: () => void;
  readonly closeConfirm: () => void;
  readonly confirmMerge: () => void;
}
