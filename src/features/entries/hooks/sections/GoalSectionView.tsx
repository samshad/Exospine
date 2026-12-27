import { GoalSection } from '../../components/sections/GoalSection';
import type { SectionViewProps } from '../../components/sections/section-view';
import { type GoalSlice, goalChoices, shownGoal } from '../../model/sections/goal';

/**
 * Container of the Goal section: supplies the Goals the Entry fits to the View. It hides (so
 * rows below do not move) when no Goal fits the currency and no link stands.
 */
export function GoalSectionView(props: SectionViewProps<GoalSlice>) {
  const { slice, core, ctx, view } = props;
  const goals = goalChoices(slice, core, ctx);
  if (goals === null) return null;
  // A link that does not fit shows as none; the slice keeps it for an Account that fits.
  const shown = shownGoal(slice, ctx.currency.code, ctx);
  if (goals.length === 0 && shown === undefined) return null;
  // A saved Transfer can change its Goal unless a Closed Account or a missing half locks it (#704).
  const open = view.mode === 'standard' || (view.mode === 'transfer' && view.lock === 'none');
  return (
    <GoalSection
      slice={shown === undefined ? { ...slice, goalId: null } : slice}
      goals={goals}
      disabled={!open}
      transfer={core.form === 'transfer'}
      onChange={(next) => {
        props.setSlice(next);
      }}
    />
  );
}
