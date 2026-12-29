import {
  ArchivedSection,
  LoadError,
  PlanSectionEmpty,
  PlanSectionHeader,
} from '@/components/domain';
import { Button } from '@/components/ui/button';
import { BUDGETS_TEXT } from '@/shared/lib/common-texts';
import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

import {
  ARCHIVED_BUDGETS_TEXT,
  EDIT_BUDGETS_TEXT,
  LOAD_FAILED_BUDGETS_TEXT,
  NEW_BUDGET_TEXT,
  NO_BUDGETS_HINT,
  NO_BUDGETS_TEXT,
  PAST_BUDGETS_TEXT,
} from '../model/budget-text';
import type { PlanBudgetsPage } from '../model/plan-budgets';
import { BudgetGroupList, BudgetRows } from './BudgetGroupList';
import { ArchivedBudgetRow } from './BudgetPlanRow';

const LIST = 'flex flex-col gap-2';

/** The Budgets section of Plan: live Budgets by Book, Past, Archived, or the empty state. */
export function PlanBudgetsView({ page }: { page: PlanBudgetsPage }) {
  const location = useLocation();
  const { model } = page;
  return (
    <div className="flex flex-col gap-4">
      <PlanSectionHeader
        title={BUDGETS_TEXT}
        editTo={model !== null && !model.isEmpty ? '/plan/budgets' : undefined}
        editText={EDIT_BUDGETS_TEXT}
      />
      {page.status === 'error' && (
        <LoadError message={LOAD_FAILED_BUDGETS_TEXT} onRetry={page.retry} />
      )}
      {model?.isEmpty === true && (
        <PlanSectionEmpty message={NO_BUDGETS_TEXT} hint={NO_BUDGETS_HINT}>
          <Button asChild>
            <Link to="/plan/budgets/new" state={modalState(location)}>
              {NEW_BUDGET_TEXT}
            </Link>
          </Button>
        </PlanSectionEmpty>
      )}
      {model !== null && <BudgetGroupList groups={model.live} />}
      {model !== null && model.past.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-muted-foreground">{PAST_BUDGETS_TEXT}</h3>
          <BudgetRows rows={model.past} />
        </div>
      )}
      {model !== null && (
        <ArchivedSection count={model.archived.length} title={ARCHIVED_BUDGETS_TEXT}>
          <ul className={LIST}>
            {model.archived.map((row) => (
              <ArchivedBudgetRow key={row.id} row={row} />
            ))}
          </ul>
        </ArchivedSection>
      )}
    </div>
  );
}
