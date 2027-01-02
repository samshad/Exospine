import { totalAmountText, useDeviceToday, useFormatting } from '@/components/domain';
import { heldRows } from '@/components/domain/held-rows';
import { useCategories, useSaveState } from '@/db';
import { useBudget, useConvertAllLimits, useRemoveLimit, useUpsertLimit } from '@/db/budgets';
import {
  type Budget,
  type BudgetId,
  type BudgetLimit,
  type Category,
  type CategoryId,
  hiddenCategories,
  type LimitMode,
  parseLimitInput,
} from '@/domain';
import { useEditorSession } from '@/shared/hooks/use-editor-session';
import { useHoldsAny } from '@/shared/hooks/use-held-saves';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { toggledInSet } from '@/shared/lib/list-sets';
import { foldQueryStatus, loadState } from '@/shared/lib/load-status';
import { toastIfNotKept, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { runUndoable } from '@/shared/lib/archive-toggle';
import { PAGE_UNCHECKED_TEXT } from '@/shared/lib/unchecked-text';
import { useEffect, useEffectEvent, useState } from 'react';
import { toast } from 'sonner';

import { saveFailedText } from '../model/budget-messages';
import { pickedCategories } from '../model/budget-scope';
import type { CategoryLimitsData } from '../model/category-limits-data';
import { limitEditing, limitsFormat, limitsPage } from '../model/category-limits-rows';
import { LIMITS_CONVERT_FAILED_TEXT, limitRemovedText } from '../model/category-limits-text';

import { useCategoryListHelp } from './use-category-list-help';

const NO_CATEGORIES: readonly Category[] = [];

/** With the name at the press: its Category may be gone when a kept limit ends. */
interface NamedLimit extends BudgetLimit {
  readonly categoryName: string;
  /** The Budget's mode and currency at the press, for the Undo those at the removal. */
  readonly under: Pick<Budget, 'limitMode' | 'currency'>;
}

/**
 * True while a mode switch, or a Save or Delete from the Budget's form, holds this Budget
 * (`heldRows`), and then until the stored Budget is read again: a number typed sooner could be
 * meant for the mode or currency that is about to go. `readFailed`: only that read is missing,
 * and it failed.
 */
function useBudgetHeld(
  budgetId: BudgetId,
  query: {
    readonly refetch: () => Promise<{ readonly isSuccess: boolean }>;
    readonly isError: boolean;
    readonly isFetching: boolean;
  },
): { held: boolean; readFailed: boolean } {
  const held = useHoldsAny(heldRows, [budgetId]);
  const [unread, setUnread] = useState(held);
  // Our own read, not `isError` alone: that can still tell of a read from before the hold ended.
  const [failed, setFailed] = useState(false);
  if (held && !unread) setUnread(true);
  if (held && failed) setFailed(false);
  const read = useEffectEvent(query.refetch);
  useEffect(() => {
    if (held || !unread) return;
    void read().then(({ isSuccess }) => {
      if (isSuccess) setUnread(false);
      else setFailed(true);
    });
    // `isError`: a Retry that reads it after a failed read frees it too.
  }, [held, unread, query.isError]);
  return {
    held: held || unread,
    readFailed: !held && unread && failed && query.isError && !query.isFetching,
  };
}

/** Container for the Category limits page: the Budget with its limits, the dialog and the writes. */
export function useCategoryLimits(budgetId: BudgetId): CategoryLimitsData {
  const query = useBudget(budgetId);
  const categoriesQuery = useCategories();
  const { findCurrency, marks, settings } = useFormatting();
  // A kept limit ends after its press: the toast comes also when this page was left.
  const upsert = useUpsertLimit<NamedLimit>((late) => {
    if (late.kind === 'not-saved') toast.error(saveFailedText(late.limit.categoryName));
  });
  const remove = useRemoveLimit();
  const convert = useConvertAllLimits((late) => {
    toast.error(late === 'not-saved' ? LIMITS_CONVERT_FAILED_TEXT : PAGE_UNCHECKED_TEXT);
  });
  const { held, readFailed } = useBudgetHeld(budgetId, query);
  const { failedSinceIdle, unsavedCount } = useSaveState();
  const [expanded, setExpanded] = useState<ReadonlySet<CategoryId>>(new Set());
  const [editingId, setEditingId] = useState<CategoryId | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<CategoryId>>(new Set());
  const session = useEditorSession(() => {
    setEditingId(null);
  }, false);

  const loaded = query.data ?? null;
  const budget = loaded?.budget ?? null;
  const limits = loaded?.limits;
  const categories = categoriesQuery.data ?? NO_CATEGORIES;
  const today = useDeviceToday();
  // Off until the Budget is read: `ready` would latch without its spending.
  const { ready, help, spent } = useCategoryListHelp(budget, today, budget !== null);
  const info = budget === null ? null : findCurrency(budget.currency);
  const format = limitsFormat(info, marks, (amount, currency) =>
    totalAmountText(amount, currency, { settings }),
  );
  const limited = limits?.map((limit) => limit.categoryId) ?? [];
  const picked = budget === null ? [] : pickedCategories(budget);
  const hidden = hiddenCategories(categories, help, {
    keep: [...picked, ...limited, ...removed],
    filter: true,
  });
  const model =
    ready && budget !== null && limits !== undefined
      ? limitsPage(budget, limits, categories, format, hidden)
      : null;
  const mode = budget?.limitMode ?? 'fixed';
  const editing = limitEditing(categories, limits, editingId, mode, info, marks);
  // Asked at the press too, which can come before the button is drawn off.
  const isHeld = () => held || heldRows.holdsAny([budgetId]);

  const check = (text: string): string | null => {
    if (info === null) return null;
    const parsed = parseLimitInput(text, mode, info, marks);
    return parsed.ok ? null : parsed.error;
  };

  const onRemove = () => {
    if (budget === null || editing?.limit === undefined || isHeld()) return;
    const { limit, category: target } = editing;
    const under = { limitMode: mode, currency: budget.currency };
    setRemoved((ids) => new Set(ids).add(target.id));
    runUndoable(session.run, {
      write: async () => {
        await remove.mutateAsync({ budgetId: budget.id, categoryId: target.id });
        return limit;
      },
      undo: (previous) => upsert.mutateAsync({ ...previous, categoryName: target.name, under }),
      doneText: () => limitRemovedText(target.name),
      failedText: saveFailedText(target.name),
      undoFailedText: saveFailedText(target.name),
      undoUncheckedText: PAGE_UNCHECKED_TEXT,
    });
  };

  const onSave = (text: string) => {
    if (budget === null || editing === null || info === null || isHeld()) return;
    const parsed = parseLimitInput(text, mode, info, marks);
    if (!parsed.ok) return;
    if (parsed.value === null) {
      if (editing.limit === undefined) setEditingId(null);
      else onRemove();
      return;
    }
    const limit: NamedLimit = {
      budgetId: budget.id,
      categoryId: editing.category.id,
      categoryName: editing.category.name,
      under: { limitMode: mode, currency: budget.currency },
      ...parsed.value,
    };
    session.run(
      () => upsert.mutateAsync(limit),
      () => toast(SAVED_TEXT),
      (error) => {
        const unchecked = error instanceof UncheckedSaveError;
        toastIfNotKept(error, unchecked ? PAGE_UNCHECKED_TEXT : saveFailedText(limit.categoryName));
      },
    );
  };

  const onMode = (next: LimitMode) => {
    if (budget === null || next === mode || convert.isPending) return;
    session.run(
      () => heldRows.hold([budget.id], convert.mutateAsync({ budgetId: budget.id, toMode: next })),
      () => undefined,
      (error) => {
        const unchecked = error instanceof UncheckedSaveError;
        toastIfNotKept(error, unchecked ? PAGE_UNCHECKED_TEXT : LIMITS_CONVERT_FAILED_TEXT);
      },
      { close: 'stay-open' },
    );
  };

  return {
    ...loadState([query, categoriesQuery]),
    status: foldQueryStatus([query, categoriesQuery, { isError: false, isSuccess: ready }]),
    budget,
    gone: query.isSuccess && loaded === null,
    model,
    categories,
    spent,
    removed,
    mode,
    converting: convert.isPending,
    expanded,
    editing,
    saving: session.controls.saving,
    held,
    readFailed,
    // On its way for the first time is not "not saved" yet.
    heldLine: { kept: held && failedSinceIdle, unsavedCount },
    onMode,
    onToggle: (id) => {
      setExpanded((open) => toggledInSet(open, id));
    },
    onEdit: setEditingId,
    onCancel: session.controls.cancel,
    onSave,
    onRemove,
    check,
  };
}
