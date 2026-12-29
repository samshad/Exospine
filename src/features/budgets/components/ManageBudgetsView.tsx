import type { BudgetTotalDisplay } from '@/domain';
import {
  LoadError,
  ManageEmpty,
  ManageHeader,
  ManageLists,
  ManageSearchField,
} from '@/components/domain';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { REMAINING_TEXT, SPENT_TEXT } from '@/shared/lib/common-texts';
import { reorderHandleText } from '@/shared/lib/manage-row-texts';

import {
  ACTIVE_BUDGETS_TEXT,
  DISPLAY_LABEL,
  MANAGE_SUBTITLE,
  MANAGE_TITLE,
  noMatchText,
  SEARCH_TEXT,
} from '../model/budget-messages';
import {
  ARCHIVED_BUDGETS_TEXT,
  LOAD_FAILED_BUDGETS_TEXT,
  NEW_BUDGET_TEXT,
  NO_BUDGETS_HINT,
  NO_BUDGETS_TEXT,
} from '../model/budget-text';
import type { BudgetRowActions, ManageBudgetsPageData } from '../model/manage-budgets';
import { ActiveBudgetActions, ActiveBudgetBody, ArchivedBudgetItem } from './ManageBudgetRow';

const DISPLAY_OPTIONS: readonly { value: BudgetTotalDisplay; label: string }[] = [
  { value: 'remaining', label: REMAINING_TEXT },
  { value: 'spent', label: SPENT_TEXT },
];

/** Manage budgets: search, the display switch, active rows to reorder, then the archived ones. */
export function ManageBudgetsView({
  page,
  actions,
}: {
  page: ManageBudgetsPageData;
  actions: BudgetRowActions;
}) {
  const { model } = page;
  return (
    <section className="flex flex-col gap-6">
      <ManageHeader
        title={MANAGE_TITLE}
        subtitle={MANAGE_SUBTITLE}
        newText={NEW_BUDGET_TEXT}
        newTo="/plan/budgets/new"
      />
      {page.status === 'error' && (
        <LoadError message={LOAD_FAILED_BUDGETS_TEXT} onRetry={page.retry} />
      )}
      {model?.isEmpty === true && (
        <ManageEmpty title={NO_BUDGETS_TEXT}>
          <p className="text-sm text-muted-foreground">{NO_BUDGETS_HINT}</p>
        </ManageEmpty>
      )}
      {model !== null && !model.isEmpty && (
        <>
          <div className="flex flex-col gap-3">
            <ManageSearchField label={SEARCH_TEXT} search={page.search} onSearch={page.onSearch} />
            <SegmentedControl
              label={DISPLAY_LABEL}
              options={DISPLAY_OPTIONS}
              value={page.display}
              onChange={page.onDisplay}
            />
          </div>
          <ManageLists
            model={model}
            search={page.search}
            onSearch={page.onSearch}
            noMatchText={noMatchText}
            activeTitle={ACTIVE_BUDGETS_TEXT}
            handleLabel={reorderHandleText}
            onMoveTo={page.onMoveTo}
            renderRow={(item) => <ActiveBudgetBody item={item} />}
            actions={actions}
            ActiveActions={ActiveBudgetActions}
            archivedTitle={ARCHIVED_BUDGETS_TEXT}
            ArchivedItem={ArchivedBudgetItem}
          />
        </>
      )}
    </section>
  );
}
