import { BudgetSection } from '../../components/sections/BudgetSection';
import type { SectionViewProps } from '../../components/sections/section-view';
import { type BudgetSlice, budgetChoices } from '../../model/sections/budget';

/**
 * Container of the Budget section: supplies the Budgets the Entry fits to the View. It hides
 * (so rows below do not move) when nothing fits, nothing would count and no link stands.
 */
export function BudgetSectionView(props: SectionViewProps<BudgetSlice>) {
  const { slice, core, ctx, view } = props;
  const choices = budgetChoices(slice, core, ctx);
  if (choices === null) return null;
  if (
    choices.manual.length === 0 &&
    choices.automatic.length === 0 &&
    slice.manualBudgetId === null
  ) {
    return null;
  }
  return (
    <BudgetSection
      slice={slice}
      manual={choices.manual}
      automatic={choices.automatic}
      disabled={view.mode !== 'standard'}
      onChange={(next) => {
        props.setSlice(next);
      }}
    />
  );
}
