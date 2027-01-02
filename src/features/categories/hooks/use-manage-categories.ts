import { useCategories, useReorderCategories } from '@/db';
import type { CategoryId } from '@/domain';
import { REORDER_FAILED_TEXT } from '@/shared/lib/common-texts';
import { loadState } from '@/shared/lib/load-status';
import { backgroundKeyOf } from '@/shared/lib/modal-route';
import { finishReorder, moveTo, orderedItems, sameOrder } from '@/shared/lib/reorder';
import { useMemo, useState } from 'react';
import { useLocation } from 'react-router';

import { buildCategoryList } from '../model/category-list';
import type { ManageCategoriesData } from '../model/manage-categories-data';
import { useOpenedCategories } from './opened-categories';

type Held = Readonly<Record<'expense' | 'income', readonly CategoryId[] | null>>;
const NONE: Held = { expense: null, income: null };

/** Container for Manage Categories: the stored Categories, grouped, plus Reorder mode. */
export function useManageCategories(background: boolean): ManageCategoriesData {
  const location = useLocation();
  const [opened, open] = useOpenedCategories(
    background ? backgroundKeyOf(location.state) : location.key,
  );
  const categories = useCategories();
  const write = useReorderCategories();
  const list = useMemo(() => buildCategoryList(categories.data ?? []), [categories.data]);
  const [reordering, setReordering] = useState(false);
  const [held, setHeld] = useState<Held>(NONE);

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
    open,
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
