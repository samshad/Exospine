import { totalAmountText, useFormatting, useOpenedOnToday } from '@/components/domain';
import { openedRow } from '@/components/domain/held-rows';
import { saveKeys, useAccounts, useMainCurrency } from '@/db';
import { useCreateGoal, useGoal, useGoalEntryCount, useGoalSavedTotals } from '@/db/goals';
import {
  type Account,
  type Goal,
  type GoalId,
  currencyChoices,
  goalPace,
  NO_CURRENCY,
  parseGoalId,
} from '@/domain';
import { editorTarget } from '@/shared/hooks/use-editor-target';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { newId } from '@/shared/lib/new-id';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import {
  buildGoal,
  type GoalEditorData,
  type GoalForm,
  goalFormErrors,
  formFromGoal,
  isGoalFormDirty,
  newGoalForm,
  paceHint,
} from '../model/goal-editor';
import { OPEN_CONTRIBUTION_STATE } from '../model/goal-detail';
import { saveFailedText } from '../model/goal-messages';
import { EDIT_GOAL_TEXT, goalPath, NEW_GOAL_TEXT } from '../model/goal-text';
import { useGoalRuns } from './use-goal-row-actions';
import { useGoalUpdate } from './use-goal-update';
import { useItemEditor } from './use-item-editor';

const NO_ACCOUNTS: readonly Account[] = [];
const ownKeys = (id: GoalId) => [saveKeys.goal(id), saveKeys.goalUpdate(id)];

function freshGoalId(): GoalId {
  const id = parseGoalId(newId());
  if (!id.ok) throw new Error('newId gave an id that is not a Goal id');
  return id.value;
}

/** Container for the Goal editor: loads what it checks against, owns the form, saves, archives, deletes. */
export function useGoalEditor(onClose: () => void, editId?: string): GoalEditorData {
  const { findCurrency, marks, currencies, settings } = useFormatting();
  const { editing, parsedId } = editorTarget(editId, parseGoalId);
  const accounts = useAccounts();
  const mainCurrency = useMainCurrency();
  const create = useCreateGoal();
  const update = useGoalUpdate();
  const { today } = useOpenedOnToday();
  const runs = useGoalRuns();
  const navigate = useNavigate();
  const [freshId] = useState(freshGoalId);
  const query = useGoal(parsedId?.ok === true ? parsedId.value : freshId);

  const stored: Goal | null = query.data ?? null;
  const loadFailed =
    editing && (parsedId?.ok !== true || query.isError || (query.isSuccess && stored === null));

  const startCurrency = stored?.currency ?? mainCurrency.data ?? null;
  const startInfo = startCurrency === null ? null : findCurrency(startCurrency);
  const start =
    stored !== null && startInfo !== null
      ? formFromGoal(stored, startInfo, marks)
      : newGoalForm(startCurrency);
  const { form, touched, session, save, shared } = useItemEditor<GoalForm>({
    start,
    isDirty: isGoalFormDirty,
    onClose,
    waits: true,
    opened: openedRow(editId, query.refetch),
    keys: ownKeys(parsedId?.ok === true ? parsedId.value : freshId),
  });
  const info = form.currency === null ? null : findCurrency(form.currency);
  const totals = useGoalSavedTotals({
    id: stored?.id ?? freshId,
    currency: stored?.currency ?? startCurrency ?? NO_CURRENCY,
  });
  const linkedCount = useGoalEntryCount(stored?.id ?? freshId);
  // The form stays closed until what it checks against has loaded, so a Save cannot skip the lock.
  const status = foldQueryStatus([query, accounts, mainCurrency, totals, linkedCount]);
  const contributions = linkedCount.data ?? 0;

  const { goal, problems } = buildGoal(form, {
    stored,
    newId: freshId,
    today,
    contributions,
    info,
    marks,
  });
  const pace =
    goal === null ||
    goal.targetAmount <= 0 ||
    info === null ||
    totals.data === undefined ||
    form.targetDate === null
      ? null
      : goalPace(goal, totals.data.saved, today);

  return {
    title: editing ? EDIT_GOAL_TEXT : NEW_GOAL_TEXT,
    loadFailed,
    status,
    form,
    errors: goalFormErrors(problems, touched),
    currency: info,
    currencies: currencyChoices(
      currencies,
      accounts.data ?? NO_ACCOUNTS,
      mainCurrency.data ?? null,
      form.currency,
    ),
    currencyLocked: stored !== null && (contributions > 0 || totals.isError || linkedCount.isError),
    today,
    pace:
      pace === null || info === null
        ? null
        : paceHint(pace, (minor) => totalAmountText(minor, info, { settings })),
    editing: stored !== null,
    archived: stored?.isArchived === true,
    invalid: problems.length > 0,
    save: () => {
      save({
        ready: status === 'ready',
        touchFields: ['name', 'amount'],
        request:
          goal === null || problems.length > 0
            ? null
            : stored === null
              ? // A new row is not held (see `heldRows`).
                {
                  write: () => create.mutateAsync(goal),
                  failedText: saveFailedText(goal.name),
                }
              : (waiting) => {
                  update(waiting, goal, {
                    // As typed: the same digits in another currency are not a new target.
                    targetChanged: form.targetText !== start.targetText,
                    failedText: saveFailedText(goal.name),
                  });
                },
      });
    },
    remove: () => {
      if (stored !== null) runs.remove(session.runRemove, stored);
    },
    contribute: () => {
      if (stored === null || shared.dirty) return;
      // Replaces the editor's history entry, so Back leaves to where the editor was opened from.
      void navigate(goalPath(stored.id), { replace: true, state: OPEN_CONTRIBUTION_STATE });
    },
    toggleArchive: () => {
      if (stored === null) return;
      if (stored.isArchived) runs.unarchive(session.run, stored);
      else runs.archive(session.run, stored);
    },
    ...shared,
    change: (patch) => {
      shared.change(patch);
      // An amount the new currency cannot take says so at once.
      const next = { ...form, ...patch };
      if (next.currency !== form.currency && next.targetText.trim() !== '') shared.touch('amount');
    },
  };
}
