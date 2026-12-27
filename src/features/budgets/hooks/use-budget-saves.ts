import { useCheckedUpdate } from '@/components/domain/use-checked-update';
import { type GoneChoice, type LateBudget, useCreateBudget, useUpdateBudget } from '@/db/budgets';
import type { Budget } from '@/domain';
import type { WaitingSession } from '@/shared/hooks/use-waiting-session';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { PAGE_UNCHECKED_TEXT } from '@/shared/lib/unchecked-text';
import { toast } from 'sonner';

import { goneChoicesText } from '../model/budget-gone-text';
import { saveFailedText } from '../model/budget-messages';

type Saved = Extract<LateBudget, { saved: unknown }>['saved'];
type OnLate = (saved: Saved) => void;
type OnNotLanded = (why: 'failed' | 'unchecked') => void;

const NOTHING_GONE: Saved = { kind: 'saved', gone: [] satisfies GoneChoice[] };

/** Hands on what a kept save tells. At "unchecked" its check goes on, so the form waits on too. */
const hear = (onLate: OnLate, onNotLanded: OnNotLanded) => (late: LateBudget) => {
  if ('kind' in late) {
    if (late.kind === 'unanswered') onNotLanded('unchecked');
  } else if (late.saved.kind === 'not-saved') onNotLanded('failed');
  else onLate(late.saved);
};
const useCheckedCreate = (onLate: OnLate, _onUnchecked: () => void, onNotLanded: OnNotLanded) =>
  useCreateBudget(hear(onLate, onNotLanded));
const useCheckedEdit = (onLate: OnLate, _onUnchecked: () => void, onNotLanded: OnNotLanded) =>
  useUpdateBudget(hear(onLate, onNotLanded));

const textsOf = ({ name }: Budget) => ({
  saved: (saved: Saved) => {
    // One that was held back is an error, never a result.
    if (saved.kind === 'saved') toast(SAVED_TEXT, { description: goneChoicesText(saved.gone) });
  },
  unchecked: PAGE_UNCHECKED_TEXT,
  failed: saveFailedText(name),
});

/** The two Saves of the Budget editor, through its session; a kept one tells its result once. */
export function useBudgetSaves() {
  const create = useCheckedUpdate(useCheckedCreate, NOTHING_GONE, { holds: false });
  const update = useCheckedUpdate(useCheckedEdit, NOTHING_GONE);
  return {
    create: (session: WaitingSession, budget: Budget) => {
      create(session, budget, textsOf(budget));
    },
    /** `opened`: the Budget as the editor read it. */
    update: (session: WaitingSession, budget: Budget, opened: Budget) => {
      update(session, { ...budget, opened }, textsOf(budget));
    },
  };
}
