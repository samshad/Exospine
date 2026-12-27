import { useCheckedUpdate } from '@/components/domain/use-checked-update';
import { type UpdateGoalResult, useUpdateGoal } from '@/db/goals';
import type { Goal } from '@/domain';
import type { WaitingSession } from '@/shared/hooks/use-waiting-session';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { PAGE_UNCHECKED_TEXT } from '@/shared/lib/unchecked-text';
import { toast } from 'sonner';

import { CURRENCY_LOCKED_TEXT, TARGET_KEPT_TEXT } from '../model/goal-text';

const sayGoalSaved = (result: UpdateGoalResult, targetChanged: boolean) => {
  if (result === 'saved') {
    toast(SAVED_TEXT);
    return;
  }
  // An Entry is linked to the Goal by now, so the stored currency and target stayed.
  const description = targetChanged
    ? `${CURRENCY_LOCKED_TEXT} ${TARGET_KEPT_TEXT}`
    : CURRENCY_LOCKED_TEXT;
  toast(SAVED_TEXT, { description });
};

/** The Save of a stored Goal, through the session of its editor. */
export function useGoalUpdate() {
  const send = useCheckedUpdate(useUpdateGoal, 'saved');
  return (
    session: WaitingSession,
    goal: Goal,
    { targetChanged, failedText }: { targetChanged: boolean; failedText: string },
  ): void => {
    send(session, goal, {
      saved: (result) => {
        sayGoalSaved(result, targetChanged);
      },
      unchecked: PAGE_UNCHECKED_TEXT,
      failed: failedText,
    });
  };
}
