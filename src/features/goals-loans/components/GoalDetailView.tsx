import { DetailHeader, LoadError } from '@/components/domain';
import { Button } from '@/components/ui/button';
import type { Goal } from '@/domain';
import type { LoadState } from '@/shared/lib/load-status';
import { GOAL_TEXT } from '@/shared/lib/common-texts';
import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

import type { GoalDetailBody } from '../model/goal-detail';
import {
  ADD_CONTRIBUTION_TEXT,
  deadlineText,
  GOAL_LOAD_FAILED_TEXT,
  GOAL_REACHED_TEXT,
  goalEditPath,
  RECURRING_CONTRIBUTION_TEXT,
  TARGET_LABEL,
} from '../model/goal-text';
import { DetailHero } from './DetailHero';
import { LinkedEntries, type LinkedEntriesData } from './LinkedEntries';

export interface GoalDetailData extends LoadState {
  readonly body: GoalDetailBody | null;
  /** The New Entry address "Add Contribution" opens; null until the last Contribution has been read. */
  readonly addContributionTo: string | null;
  readonly onToggle: () => void;
  /** Opens the Recurring contribution dialog from the empty list. */
  readonly onRecurring: () => void;
  readonly list: LinkedEntriesData;
}

/** One Goal: title and actions, hero with metrics, and the Entries linked to it (stories 24 to 30). */
export function GoalDetailView({ goal, data }: { goal: Goal; data: GoalDetailData }) {
  const location = useLocation();
  return (
    <div className="flex flex-col gap-4">
      <DetailHeader
        kicker={GOAL_TEXT}
        titleClassName="text-2xl font-semibold break-words"
        title={goal.name}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to={goalEditPath(goal.id)} state={modalState(location)}>
                Edit
              </Link>
            </Button>
            {data.addContributionTo === null ? (
              <Button type="button" disabled>
                {ADD_CONTRIBUTION_TEXT}
              </Button>
            ) : (
              <Button asChild>
                <Link to={data.addContributionTo} state={modalState(location)}>
                  {ADD_CONTRIBUTION_TEXT}
                </Link>
              </Button>
            )}
          </>
        }
      />
      {data.status === 'error' && (
        <LoadError message={GOAL_LOAD_FAILED_TEXT} onRetry={data.retry} />
      )}
      {data.body === null ? (
        <div aria-hidden="true" className="h-40 rounded-lg border" />
      ) : (
        <DetailHero
          name={goal.name}
          currency={goal.currency}
          headlineLabel={data.body.hero.label}
          lead={data.body.hero.lead}
          targetLabel={TARGET_LABEL}
          targetAmount={goal.targetAmount}
          ratio={data.body.stats.ratio}
          badges={data.body.stats.reached ? [GOAL_REACHED_TEXT] : []}
          markerRatio={data.body.stats.reached ? 100 : null}
          metrics={data.body.metrics}
          statusLine={deadlineText(data.body.stats.deadline)}
          onToggle={data.onToggle}
        />
      )}
      <LinkedEntries
        data={data.list}
        empty={
          <div>
            <Button type="button" variant="outline" onClick={data.onRecurring}>
              {RECURRING_CONTRIBUTION_TEXT}
            </Button>
          </div>
        }
      />
    </div>
  );
}
