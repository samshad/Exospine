import { LoadError, totalAmountText, useFormatting } from '@/components/domain';
import { Badge } from '@/components/ui/badge';
import { useId } from 'react';

import type { GoalCardData, GoalCardModel } from '../model/goal-card';
import type { QuickDepositsData } from '../model/quick-deposit';
import { GoalLink } from './GoalLink';
import { QuickDeposits } from './QuickDeposits';
import {
  deadlineText,
  GOAL_REACHED_TEXT,
  LOAD_FAILED_GOALS_TEXT,
  paceText,
} from '../model/goal-text';

/** The deadline status, or the "Goal reached" badge once Saved has met the Target; nothing while Saved loads. */
function GoalStatus({ card }: { card: GoalCardModel }) {
  const { stats } = card;
  if (stats === null) return null;
  if (stats.reached) return <Badge variant="secondary">{GOAL_REACHED_TEXT}</Badge>;
  const text = deadlineText(stats.deadline);
  return text === null ? null : <span className="text-sm text-muted-foreground">{text}</span>;
}

function PaceHint({ card }: { card: GoalCardModel }) {
  const { settings, findCurrency } = useFormatting();
  const pace = card.stats?.pace;
  if (pace?.kind !== 'pace') return null;
  const amount = totalAmountText(pace.perMonth, findCurrency(card.currency), { settings });
  return <span className="text-sm text-muted-foreground">{paceText(amount, pace.months)}</span>;
}

/**
 * One Goal: name and status, the meter full width, the amount line and pace hint, then the chips.
 * The card opens the Goal page; the chips sit outside that link, so tapping one never opens it. The
 * chips are a group named by the Goal, so each "+10" is told apart from the next card's.
 */
export function GoalCard({ data, deposits }: { data: GoalCardData; deposits: QuickDepositsData }) {
  const { card } = data;
  const nameId = useId();
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <GoalLink card={card} nameId={nameId} status={<GoalStatus card={card} />}>
        <PaceHint card={card} />
      </GoalLink>
      {data.status === 'error' && (
        <LoadError message={LOAD_FAILED_GOALS_TEXT} onRetry={data.retry} />
      )}
      <QuickDeposits deposits={deposits} labelledBy={nameId} />
    </li>
  );
}
