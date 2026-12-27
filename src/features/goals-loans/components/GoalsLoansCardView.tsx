import { PlanningCard } from '@/components/domain/PlanningCard';

import {
  GOALS_LOANS_CARD_TEXT,
  GOALS_MANAGE_PATH,
  LOAD_FAILED_GOALS_LOANS_TEXT,
  MANAGE_LINK_TEXT,
} from '../model/goal-text';
import type { GoalsLoansCardPage } from '../model/goals-loans-card';
import { GoalOverviewRow } from './GoalOverviewRow';
import { LoanCard } from './LoanCard';

/**
 * The Overview Goals & Loans card: pinned open Goals, then Loans, its empty text, its own load
 * error, or a blank while loading. Under `hideWhenEmpty` only a card known to be empty hides.
 */
export function GoalsLoansCardView(props: { page: GoalsLoansCardPage; hideWhenEmpty: boolean }) {
  const { page } = props;
  return (
    <PlanningCard
      {...props}
      title={GOALS_LOANS_CARD_TEXT}
      link={{ to: GOALS_MANAGE_PATH, text: MANAGE_LINK_TEXT }}
      loadFailedText={LOAD_FAILED_GOALS_LOANS_TEXT}
    >
      {page.rows.length > 0 && (
        <ul className="flex flex-col gap-2">
          {page.rows.map((row) =>
            row.kind === 'goal' ? (
              <GoalOverviewRow key={row.card.id} card={row.card} />
            ) : (
              <LoanCard key={row.card.id} card={row.card} books={page.books} />
            ),
          )}
        </ul>
      )}
    </PlanningCard>
  );
}
