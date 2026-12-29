import type { CivilDate, Goal, GoalTotalDisplay } from '@/domain';
import { GOALS_TEXT } from '@/shared/lib/common-texts';

import { GoalCard } from './components/GoalCard';
import { ItemsSection, type ItemsSectionTexts } from './components/ItemsSection';
import { useGoalCard, useGoalsSection } from './hooks/use-goals-section';
import { useQuickDeposit } from './hooks/use-quick-deposit';
import {
  EDIT_GOALS_TEXT,
  GOALS_MANAGE_PATH,
  LOAD_FAILED_GOALS_TEXT,
  NEW_GOAL_PATH,
  NEW_GOAL_TEXT,
  NO_GOALS_TEXT,
} from './model/goal-text';

const GOAL_SECTION_TEXTS: ItemsSectionTexts = {
  title: GOALS_TEXT,
  editTo: GOALS_MANAGE_PATH,
  editText: EDIT_GOALS_TEXT,
  loadFailed: LOAD_FAILED_GOALS_TEXT,
  empty: NO_GOALS_TEXT,
  newText: NEW_GOAL_TEXT,
  newTo: NEW_GOAL_PATH,
};

/** One Goal's container: its own Saved read and chips, handed to the card. */
function GoalCardItem({
  goal,
  today,
  display,
}: {
  goal: Goal;
  today: CivilDate;
  display: GoalTotalDisplay;
}) {
  return <GoalCard data={useGoalCard(goal, today, display)} deposits={useQuickDeposit(goal)} />;
}

/** The Goals section of the Plan page. Goals have no Book, so it takes no scope. */
export function PlanGoalsSection() {
  const page = useGoalsSection();
  return (
    <ItemsSection
      page={page}
      items={page.goals}
      texts={GOAL_SECTION_TEXTS}
      renderItem={(goal) => (
        <GoalCardItem key={goal.id} goal={goal} today={page.today} display={page.display} />
      )}
    />
  );
}
