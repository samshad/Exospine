import { errorMessage, useCategoryEntryFacts, useMergeCategory, useSavedTitles } from '@/db';
import {
  type Category,
  type CategoryMergeRefusal,
  categorySavedTitles,
  isSubcategory,
  subcategoriesOf,
} from '@/domain';
import type { EditorSession } from '@/shared/hooks/use-editor-session';
import { refusable } from '@/shared/lib/refusable';
import { toastIfNotKept, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { mergeConfirmTitle, mergedToastText, mergePickerTitle } from '@/shared/lib/merge-texts';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  categoryMergeSearchIn,
  categoryMergeTargets,
  mergeCategoryLabel,
} from '../model/category-merge';
import type { CategoryMergeData } from '../model/category-merge-data';
import {
  MERGE_FAILED_TEXT,
  MERGE_UNCHECKED_TEXT,
  mergeConfirmBody,
  mergeConfirmLines,
  mergeEmptyText,
  mergeRefusalText,
} from '../model/category-messages';

/** A merge the re-check refused: nothing was written. */
const mergeRefusal = refusable<CategoryMergeRefusal>();

interface Pending {
  readonly source: Category;
  readonly run: EditorSession['run'];
  readonly target: Category | null;
}

/** Container for Category Merge: picker, confirm, then one write through the caller's runner. */
export function useCategoryMerge(all: readonly Category[]): {
  data: CategoryMergeData;
  start: (source: Category, run: EditorSession['run']) => void;
} {
  // A kept merge ends after its press: the toast comes also when this page was left.
  const merge = useMergeCategory((late) => {
    if (late.kind === 'error' && late.error instanceof UncheckedSaveError) {
      toast.error(MERGE_UNCHECKED_TEXT);
      return;
    }
    toast.error(MERGE_FAILED_TEXT, {
      description:
        late.kind === 'refused'
          ? mergeRefusalText(late.refusal, mergeCategoryLabel(late.input.target, all))
          : errorMessage(late.error),
    });
  });
  const [pending, setPending] = useState<Pending | null>(null);
  const facts = useCategoryEntryFacts(pending?.source.id ?? null);
  const titles = useSavedTitles();

  const source = pending?.source ?? null;
  const target = pending?.target ?? null;
  const targets = source === null ? [] : categoryMergeTargets(source, all);
  const sourceLabel = source === null ? '' : mergeCategoryLabel(source, all);
  const targetLabel = target === null ? '' : mergeCategoryLabel(target, all);
  const entryFacts = facts.data;
  const savedTitles = titles.data;
  const ready = entryFacts !== undefined && savedTitles !== undefined;

  const lines =
    source !== null && entryFacts !== undefined && savedTitles !== undefined
      ? mergeConfirmLines(
          targetLabel,
          !isSubcategory(source) && subcategoriesOf(source.id, all).length > 0,
          entryFacts.length,
          categorySavedTitles(source, savedTitles).length,
        )
      : [];

  const confirmMerge = () => {
    if (pending === null || target === null || !ready || merge.isPending) return;
    const { source: from, run } = pending;
    const to = target;
    const toLabel = targetLabel;
    run(
      async () => {
        const result = await merge.mutateAsync({ source: from, target: to });
        if (result.kind === 'refused') mergeRefusal.refuse(result.refusal);
      },
      () => {
        setPending(null);
        toast.success(mergedToastText(toLabel));
      },
      (error) => {
        setPending(null);
        const refusal = mergeRefusal.refusedBy(error);
        if (refusal !== null) {
          toast.error(MERGE_FAILED_TEXT, {
            description: mergeRefusalText(refusal.refused, toLabel),
          });
        } else if (error instanceof UncheckedSaveError) toast.error(MERGE_UNCHECKED_TEXT);
        else toastIfNotKept(error, MERGE_FAILED_TEXT, errorMessage(error));
      },
    );
  };

  return {
    start: (from, run) => {
      setPending({ source: from, run, target: null });
    },
    data: {
      picker: {
        open: source !== null && target === null,
        title: mergePickerTitle(sourceLabel),
        emptyText: source === null ? '' : mergeEmptyText(source),
        options: targets,
        searchIn: source === null ? [] : categoryMergeSearchIn(source, targets, all),
      },
      confirm: {
        open: target !== null,
        title: mergeConfirmTitle(targetLabel),
        body: source === null || target === null ? '' : mergeConfirmBody(sourceLabel, targetLabel),
        lines,
        ready,
      },
      merging: merge.isPending,
      pick: (picked) => {
        setPending((current) => (current !== null ? { ...current, target: picked } : current));
      },
      closePicker: () => {
        setPending(null);
      },
      closeConfirm: () => {
        if (!merge.isPending) setPending(null);
      },
      confirmMerge,
    },
  };
}
