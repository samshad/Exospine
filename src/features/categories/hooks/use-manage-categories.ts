import { useCategories, useReorderCategories } from '@/db';
import type { CategoryId } from '@/domain';
import { REORDER_FAILED_TEXT } from '@/shared/lib/common-texts';
import { loadState } from '@/shared/lib/load-status';
import { finishReorder, moveTo, orderedItems, sameOrder } from '@/shared/lib/reorder';
import { useMemo, useState } from 'react';

import { buildCategoryList } from '../model/category-list';
import type { ManageCategoriesData } from '../model/manage-categories-data';

type Held = Readonly<Record<'expense' | 'income', readonly CategoryId[] | null>>;
const NONE: Held = { expense: null, income: null };

/** Container for Manage Categories: the stored Categories, grouped, plus Reorder mode. */
export function useManageCategories(): ManageCategoriesData {
  const categories = useCategories();
  const write = useReorderCategories();
  const list = useMemo(() => buildCategoryList(categories.data ?? []), [categories.data]);
  const [reordering, setReordering] = useState(false);
  const [held, setHeld] = useState<Held>(NONE);
  const [opened, setOpened] = useState<ReadonlySet<CategoryId>>(new Set());

  const saved = {
    expense: list.expense.map((g) => g.category),
    income: list.income.map((g) => g.category),
  };
  const shown = {
    expense: orderedItems(saved.expense, held.expense),
    income: orderedItems(saved.income, held.income),
  };
  const dirty =
    reordering &&
    (!sameOrder(saved.expense, shown.expense) || !sameOrder(saved.income, shown.income));
  const leave = () => {
    setReordering(false);
    setHeld(NONE);
  };

  return {
    ...loadState([categories]),
    list,
    opened,
    open: (id) => {
      setOpened((current) => new Set(current).add(id));
    },
    reorder: {
      active: reordering,
      saving: write.isPending,
      ...shown,
      shouldBlock: () => dirty,
      start: () => {
        setReordering(true);
      },
      cancel: () => {
        if (!write.isPending) leave();
      },
      moveTo: (id, index) => {
        const kind = shown.expense.some((c) => c.id === id) ? 'expense' : 'income';
        setHeld({
          ...held,
          [kind]: moveTo(
            shown[kind].map((c) => c.id),
            id,
            index,
          ),
        });
      },
      done: () => {
        finishReorder({
          saving: write.isPending,
          dirty,
          save: (settled) => {
            const groups = [shown.expense, shown.income].map((group) => group.map((c) => c.id));
            write.mutate({ current: categories.data ?? [], groups }, settled);
          },
          leave,
          failedText: REORDER_FAILED_TEXT,
        });
      },
    },
  };
}
