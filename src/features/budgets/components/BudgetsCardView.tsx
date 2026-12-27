import { PlanningCard } from '@/components/domain/PlanningCard';
import { BUDGETS_TEXT } from '@/shared/lib/common-texts';
import { PLAN_PATH } from '@/shared/lib/new-entry-address';

import { LOAD_FAILED_BUDGETS_TEXT, OPEN_PLAN_TEXT } from '../model/budget-text';
import type { BudgetsCardPage } from '../model/budgets-card';
import { BudgetGroupList } from './BudgetGroupList';

/** The Overview Budgets card: pinned live Budgets, its empty text, its load error, or a blank while loading. */
export function BudgetsCardView(props: { page: BudgetsCardPage; hideWhenEmpty: boolean }) {
  return (
    <PlanningCard
      {...props}
      title={BUDGETS_TEXT}
      link={{ to: PLAN_PATH, text: OPEN_PLAN_TEXT }}
      loadFailedText={LOAD_FAILED_BUDGETS_TEXT}
    >
      <BudgetGroupList groups={props.page.groups} />
    </PlanningCard>
  );
}
