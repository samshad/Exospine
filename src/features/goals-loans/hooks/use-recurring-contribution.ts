import { GOAL_STOPPED_TEXT } from '@/components/domain/resolution-toast';
import { totalAmountText, useFormatting, useOpenedOnToday } from '@/components/domain';
import {
  newEntryId,
  useAccounts,
  useBooks,
  useCategories,
  useCategoryHelp,
  useSaveState,
} from '@/db';
import { useGoalSavedTotals, useSaveGoalContribution } from '@/db/goals';
import {
  clampedMinorUnits,
  type Goal,
  type GoalId,
  goalRemaining,
  isTooLarge,
  utcMillis,
} from '@/domain';
import { useEditorSession } from '@/shared/hooks/use-editor-session';
import { createHeldSaves, useHoldsAny } from '@/shared/hooks/use-held-saves';
import { useKeptSave } from '@/shared/hooks/use-kept-save';
import { deviceNow } from '@/shared/lib/device-clock';
import { foldQueryStatus, type LoadStatus } from '@/shared/lib/load-status';
import { newId } from '@/shared/lib/new-id';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  type ContributionData,
  type ContributionForm,
  contributionRows,
  contributionView,
  newContributionForm,
} from '../model/contribution-form';
import {
  contributionNoteText,
  RECURRING_FAILED_TEXT,
  RECURRING_SAVED_TEXT,
} from '../model/goal-text';

/**
 * Goals whose Recurring contribution is not surely settled (#663): the next one waits for it. Owner:
 * the Goals feature. Lifetime: from the press until it settles; module-level so it outlives the
 * dialog and the page.
 */
const heldContributions = createHeldSaves<GoalId>();

/** Container for the Recurring contribution dialog: reads what it needs, owns the form, writes one series. */
export function useRecurringContribution(goal: Goal, onClose: () => void): ContributionData {
  const { findCurrency, marks, settings } = useFormatting();
  const accounts = useAccounts();
  const categories = useCategories();
  const books = useBooks();
  const totals = useGoalSavedTotals(goal);
  const write = useSaveGoalContribution();
  const { today, openedOn } = useOpenedOnToday();
  const helpRead = useCategoryHelp(today);
  const [edits, setEdits] = useState<Partial<ContributionForm>>({});
  const session = useEditorSession(onClose, false);
  const { keep } = useKeptSave();
  const held = useHoldsAny(heldContributions, [goal.id]);
  const { failedSinceIdle, unsavedCount } = useSaveState();

  const info = findCurrency(goal.currency);
  const remaining = totals.data === undefined ? null : goalRemaining(goal, totals.data.saved);
  const left = remaining === null || isTooLarge(remaining) ? null : clampedMinorUnits(remaining);
  const base = foldQueryStatus([
    accounts,
    categories,
    books,
    totals,
    { isError: false, isSuccess: helpRead.ready },
  ]);
  // A Saved too large to show cannot be planned against.
  const status: LoadStatus =
    base === 'ready' && remaining !== null && left === null ? 'error' : base;
  const form: ContributionForm = { ...newContributionForm(openedOn), ...edits };
  const view =
    status === 'ready' && left !== null
      ? contributionView(form, {
          currency: goal.currency,
          accounts: accounts.data ?? [],
          categories: categories.data ?? [],
          info,
          marks,
          remaining: left,
        })
      : null;

  const save = () => {
    if (view === null || !view.canSave || session.submitting.current) return;
    if (heldContributions.holdsAny([goal.id])) return;
    const built = contributionRows(form, view, {
      goalName: goal.name,
      books: books.data ?? [],
      today,
      now: utcMillis(deviceNow()),
      ids: [newEntryId(), newEntryId()],
      group: newId(),
      fallbackId: newId,
    });
    if (built === null) return;
    session.run(
      () => heldContributions.hold([goal.id], write.mutateAsync({ goalId: goal.id, ...built })),
      ({ goalStopped }) =>
        toast(goalStopped ? `${RECURRING_SAVED_TEXT}. ${GOAL_STOPPED_TEXT}` : RECURRING_SAVED_TEXT),
      (error) => {
        if (!keep(error, onClose)) toastIfNotKept(error, RECURRING_FAILED_TEXT);
      },
    );
  };

  return {
    status,
    info,
    today,
    form,
    view,
    categories: categories.data ?? [],
    help: helpRead.help,
    note:
      left === null
        ? null
        : contributionNoteText(goal.name, totalAmountText(left, info, { settings })),
    reached: left === 0,
    saving: session.controls.saving,
    held,
    // On its way for the first time is not "not saved" yet.
    kept: held && failedSinceIdle,
    unsavedCount,
    cancel: session.controls.cancel,
    discard: session.controls.discard,
    change: (patch) => {
      setEdits((current) => ({ ...current, ...patch }));
    },
    save,
  };
}
