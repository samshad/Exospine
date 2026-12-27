import { KeptLine } from '@/components/domain/KeptLine';

import { ActiveGoalActions, ActiveGoalBody, ArchivedGoalItem } from './components/ManageGoalParts';
import { ManageTabs } from './components/ManageTabs';
import { ManageView, type ManageTexts } from './components/ManageView';
import { useGoalDeleteWait, useGoalRowActions } from './hooks/use-goal-row-actions';
import { useGoalRowStatus, useManageGoals } from './hooks/use-manage-goals';
import { noMatchText } from './model/goal-messages';
import {
  ACTIVE_GOALS_TEXT,
  ARCHIVED_GOALS_TEXT,
  LOAD_FAILED_GOALS_TEXT,
  MANAGE_SUBTITLE,
  MANAGE_TITLE,
  NEW_GOAL_PATH,
  NEW_GOAL_TEXT,
  NO_GOALS_TEXT,
  SEARCH_GOALS_TEXT,
} from './model/goal-text';
import type { GoalRowActions, ManageGoalItem } from './model/manage-goals';

const GOAL_MANAGE_TEXTS: ManageTexts = {
  title: MANAGE_TITLE,
  subtitle: MANAGE_SUBTITLE,
  newText: NEW_GOAL_TEXT,
  newTo: NEW_GOAL_PATH,
  loadFailed: LOAD_FAILED_GOALS_TEXT,
  empty: NO_GOALS_TEXT,
  searchLabel: SEARCH_GOALS_TEXT,
  activeTitle: ACTIVE_GOALS_TEXT,
  archivedTitle: ARCHIVED_GOALS_TEXT,
  noMatch: noMatchText,
};

/** One active row's container: its own Saved read, handed to the row body. */
function GoalRowBody({ item }: { item: ManageGoalItem }) {
  return <ActiveGoalBody item={item} status={useGoalRowStatus(item)} />;
}

interface RowProps {
  item: ManageGoalItem;
  actions: GoalRowActions;
}

function GoalActiveActions(props: RowProps) {
  return <ActiveGoalActions {...props} deleteOff={useGoalDeleteWait(props.item.id).held} />;
}

/** Why the Delete of an active row is off. */
function GoalRowWait({ item }: { item: ManageGoalItem }) {
  return <KeptLine {...useGoalDeleteWait(item.id).wait} className="basis-full" />;
}

function GoalArchivedItem(props: RowProps) {
  const { held, wait } = useGoalDeleteWait(props.item.id);
  return (
    <ArchivedGoalItem
      {...props}
      deleteOff={held}
      below={<KeptLine {...wait} className="basis-full" />}
    />
  );
}

/** Route container for `/plan/goals`: the Goals tab of Manage (the Loans tab is `ManageLoansPage`). */
export function ManageGoalsPage() {
  return (
    <ManageView
      page={useManageGoals()}
      actions={useGoalRowActions()}
      texts={GOAL_MANAGE_TEXTS}
      tabs={<ManageTabs active="goals" />}
      renderBody={(item) => <GoalRowBody item={item} />}
      ActiveActions={GoalActiveActions}
      ActiveBelow={GoalRowWait}
      ArchivedItem={GoalArchivedItem}
    />
  );
}
