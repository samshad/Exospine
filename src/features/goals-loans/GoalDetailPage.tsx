import type { Goal } from '@/domain';
import { GOAL_TEXT } from '@/shared/lib/common-texts';
import { lazyNamed } from '@/shared/lib/lazy-page';
import { Suspense } from 'react';

import { GoalDetailView } from './components/GoalDetailView';
import { ItemRoute } from './components/ItemRoute';
import { useGoalLookup, useGoalPage } from './hooks/use-goal-page';
import { useGoalSelection } from './hooks/use-goal-selection';
import { useRecurringContribution } from './hooks/use-recurring-contribution';
import { useRemoveFromGoalAction } from './hooks/use-remove-from-goal';
import { GOAL_GONE_TEXT, GOAL_LOAD_FAILED_TEXT } from './model/goal-text';

/** Loads the first time the dialog opens, so the Goal page itself stays small. */
const RecurringContributionDialog = lazyNamed(
  () => import('./components/RecurringContributionDialog'),
  'RecurringContributionDialog',
);

/** Reads what the dialog needs only while it is open. */
function ContributionDialog({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const data = useRecurringContribution(goal, onClose);
  return <RecurringContributionDialog data={data} currency={goal.currency} />;
}

function GoalDetailLoaded({ goal }: { goal: Goal }) {
  const page = useGoalPage(goal);
  const selection = useGoalSelection(
    page.rows.map((item) => item.row),
    goal.id,
  );
  const remove = useRemoveFromGoalAction(selection, goal.id);
  return (
    <>
      <GoalDetailView
        goal={goal}
        data={{
          ...page,
          onRecurring: page.recurring.show,
          list: {
            rows: page.rows,
            count: page.count,
            loading: page.listLoading,
            books: page.books,
            hasMore: page.hasMore,
            onMore: page.onMore,
            selection: { state: selection, tools: 'goal', ...remove },
          },
        }}
      />
      {page.recurring.open && (
        <Suspense fallback={null}>
          <ContributionDialog goal={goal} onClose={page.recurring.hide} />
        </Suspense>
      )}
    </>
  );
}

/** `/plan/goals/:goalId`. Behind a dialog the address prop stands in for the dialog's own. */
export function GoalDetailPage({ goalId }: { goalId?: string }) {
  return (
    <ItemRoute
      id={goalId}
      param="goalId"
      useLookup={useGoalLookup}
      loadingText={GOAL_TEXT}
      failedText={GOAL_LOAD_FAILED_TEXT}
      goneText={GOAL_GONE_TEXT}
    >
      {(goal) => <GoalDetailLoaded key={goal.id} goal={goal} />}
    </ItemRoute>
  );
}
