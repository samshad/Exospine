import {
  type KindSwitchRefused,
  useBooks,
  useBudgetLimits,
  useBudgets,
  useCategoryEntryFacts,
  useCreateCategory,
  useSaveCategory,
  useTaxEnabled,
  useTaxFilings,
} from '@/db';
import {
  type Book,
  type Budget,
  type BudgetLimit,
  type Category,
  type CategoryId,
  type FiledTouch,
  hasKindSwitchImpact,
  kindSwitchImpact,
  type KindSwitchEntry,
  kindSwitchRefusal,
  type LevelMovePlan,
  type TaxFiling,
  touchedFilings,
} from '@/domain';
import { useReturnFocus } from '@/shared/hooks/use-return-focus';
import type { WaitingSession } from '@/shared/hooks/use-waiting-session';
import { refusable } from '@/shared/lib/refusable';
import { toastIfNotKept, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { PAGE_UNCHECKED_TEXT } from '@/shared/lib/unchecked-text';
import { useState } from 'react';
import { toast } from 'sonner';

import type { CategoryEditorData, KindSwitchRefusal } from '../model/category-editor-data';
import { buildCategory, type CategoryForm, formNote, switchesKind } from '../model/category-form';
import { saveFailedText, SAVED_TEXT, subCreatedText } from '../model/category-messages';
import { planEdit } from '../model/category-move';
import { kindSwitchText, type KindSwitchText } from '../model/kind-switch-text';

export interface CategorySaveInput {
  readonly entryId: CategoryId | null;
  readonly editing: boolean;
  readonly status: CategoryEditorData['status'];
  readonly form: CategoryForm;
  /** The person set the Kind in this form; an untouched one follows the stored row. */
  readonly kindTouched: boolean;
  readonly stored: Category | null;
  readonly all: readonly Category[];
  readonly newCategoryId: string;
  readonly subcategoryOrder: readonly CategoryId[] | null;
  readonly session: Pick<WaitingSession, 'run' | 'submitting' | 'wait'>;
  readonly setNameError: (error: string | null) => void;
}

export interface CategorySaveData {
  readonly kindSwitch: CategoryEditorData['kindSwitch'];
  readonly save: () => void;
}

/** At most one of the two Kind switch dialogs: the refusal, or the question with its write. */
type SwitchDialog =
  | { readonly refusal: KindSwitchRefusal }
  | { readonly text: KindSwitchText; readonly run: () => void };

/** A switch that the fresh check of the save refused: nothing was written. */
const switchRefusal = refusable<KindSwitchRefused>();

/** Container for saving a Category (create/edit, level moves, and Kind-switch confirmation). */
export function useCategorySave({
  entryId,
  editing,
  status,
  form,
  kindTouched,
  stored,
  all,
  newCategoryId,
  subcategoryOrder,
  session,
  setNameError,
}: CategorySaveInput): CategorySaveData {
  const create = useCreateCategory();
  // A kept switch ends after its press, maybe with the editor closed: a toast, never a dialog.
  const update = useSaveCategory((late) => {
    if (late.kind === 'failed') {
      toast.error(saveFailedText(late.category.name));
      return;
    }
    const { storedName, touch, books: bookList, taxOn } = late.refused;
    const context = { books: bookList, taxOn };
    const { title, text } = kindSwitchRefusal(storedName, late.category.kind, touch, context);
    toast.error(title, {
      description: text,
      duration: Infinity,
      closeButton: true,
      // The button is drawn 20 px: this makes the area a finger can tap 44 px.
      classNames: {
        closeButton:
          'after:absolute after:-top-[11px] after:-left-[11px] after:-right-[15px] after:-bottom-[15px]',
      },
    });
  });
  const facts = useCategoryEntryFacts(entryId);
  const filings = useTaxFilings();
  const books = useBooks();
  const taxEnabled = useTaxEnabled();
  const budgets = useBudgets();
  const limits = useBudgetLimits();
  const [dialog, setDialog] = useState<SwitchDialog | null>(null);
  // The Kind the form began with, then the one it last saved: the stored row can move meanwhile.
  const [kindBefore, setKindBefore] = useState(stored?.kind);
  if (kindBefore === undefined && stored !== null) setKindBefore(stored.kind);
  const { submitting: submittingRef } = session;
  const { remember, onCloseAutoFocus } = useReturnFocus();

  const save = () => {
    if (status !== 'ready' || submittingRef.current || formNote(form) !== null) return;
    remember();
    const built = buildCategory(form, { categories: all, stored, newId: newCategoryId });
    if (!built.ok) {
      setNameError(built.nameError);
      return;
    }
    setNameError(null);
    const { category } = built;
    const done = () => {
      toast(
        !editing && built.parent !== null
          ? subCreatedText(category.name, built.parent.name)
          : SAVED_TEXT,
      );
    };
    const failed = (error: unknown) => {
      toastIfNotKept(error, saveFailedText(category.name));
    };
    if (stored === null) {
      // Sent again, a create leaves the row that is there: a correction would be dropped (#738).
      session.run(
        () => create.mutateAsync(category),
        done,
        (error) => {
          if (!session.wait(error, done)) failed(error);
        },
      );
      return;
    }
    const plan = planEdit(category, stored, all);
    if (!plan.ok) {
      submittingRef.current = false;
      setNameError(plan.nameError);
      if (plan.nameError === null) toast.error(saveFailedText(category.name));
      return;
    }
    const refuse = (touch: FiledTouch, bookList: readonly Book[], taxOn: boolean) => {
      const context = { books: bookList, taxOn };
      setDialog({ refusal: kindSwitchRefusal(category.name, category.kind, touch, context) });
    };
    const kindSwitched = switchesKind(category.kind, {
      touched: kindTouched,
      began: kindBefore ?? stored.kind,
      stored: stored.kind,
    });
    const commit = (move: LevelMovePlan | null) => {
      setKindBefore(category.kind);
      session.run(
        async () => {
          const result = await update.mutateAsync({
            category,
            switchesKind: kindSwitched,
            subcategoryOrder,
            move,
          });
          if (result.kind === 'refused') switchRefusal.refuse(result);
        },
        done,
        (error) => {
          const refusal = switchRefusal.refusedBy(error);
          if (refusal !== null) {
            const { touch, books: bookList, taxOn } = refusal.refused;
            refuse(touch, bookList, taxOn);
          } else if (error instanceof UncheckedSaveError) toast.error(PAGE_UNCHECKED_TEXT);
          else failed(error);
        },
      );
    };
    if (category.kind === stored.kind) {
      commit(plan.move);
      return;
    }
    const ask = (
      entries: readonly KindSwitchEntry[],
      filed: readonly TaxFiling[],
      bookList: readonly Book[],
      taxOn: boolean,
      budgetList: readonly Budget[],
      limitList: readonly BudgetLimit[],
    ) => {
      // Nothing "after": under the other Kind, every one of these Entries changes side.
      const touch = touchedFilings({
        before: entries,
        after: [],
        filings: filed,
        books: bookList,
        categories: all,
      });
      if (touch !== null) {
        refuse(touch, bookList, taxOn);
        return;
      }
      const impact = kindSwitchImpact(stored, all, entries, budgetList, limitList);
      if (!hasKindSwitchImpact(impact)) {
        commit(plan.move);
        return;
      }
      setDialog({
        text: kindSwitchText(category.name, impact, taxOn),
        run: () => {
          commit(plan.move);
        },
      });
    };
    // A read not loaded yet (or failed) is fetched now, so Save never sits dead.
    submittingRef.current = true;
    void Promise.all([
      facts.isSuccess ? facts : facts.refetch(),
      filings.isSuccess ? filings : filings.refetch(),
      books.isSuccess ? books : books.refetch(),
      taxEnabled.isSuccess ? taxEnabled : taxEnabled.refetch(),
      budgets.isSuccess ? budgets : budgets.refetch(),
      limits.isSuccess ? limits : limits.refetch(),
    ]).then(([entries, filed, bookList, tax, budgetList, limitList]) => {
      submittingRef.current = false;
      if (
        entries.isSuccess &&
        filed.isSuccess &&
        bookList.isSuccess &&
        tax.isSuccess &&
        budgetList.isSuccess &&
        limitList.isSuccess
      ) {
        ask(entries.data, filed.data, bookList.data, tax.data, budgetList.data, limitList.data);
      } else {
        toast.error(saveFailedText(category.name));
      }
    });
  };

  const close = () => {
    setDialog(null);
  };
  return {
    kindSwitch: {
      text: dialog !== null && 'text' in dialog ? dialog.text : null,
      refusal: dialog !== null && 'refusal' in dialog ? dialog.refusal : null,
      cancel: close,
      confirm: () => {
        if (dialog !== null && 'run' in dialog) dialog.run();
        close();
      },
      onCloseAutoFocus,
    },
    save,
  };
}
