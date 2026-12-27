import type { Budget, BudgetPeriod } from '@/domain';

import { BudgetBreakdownCard } from './components/BudgetBreakdownCard';
import { BudgetTrajectoryCard } from './components/BudgetTrajectoryCard';
import { useBudgetBreakdown } from './hooks/use-budget-breakdown';
import { useBudgetTrajectory } from './hooks/use-budget-trajectory';
import type { BreakdownFilter } from './model/breakdown-card';

function Breakdown({
  budget,
  period,
  filter,
}: {
  budget: Budget;
  period: BudgetPeriod;
  filter: BreakdownFilter;
}) {
  return (
    <BudgetBreakdownCard
      budget={budget}
      data={useBudgetBreakdown(budget, period, filter)}
      selected={filter.selected}
      onSelect={filter.onSelect}
    />
  );
}

function Trajectory({ budget, period }: { budget: Budget; period: BudgetPeriod }) {
  return <BudgetTrajectoryCard side={budget.side} data={useBudgetTrajectory(budget, period)} />;
}

/** The chart cards under a Budget's metrics (plan M3.2c §5): the Category breakdown, then the trajectory, for the shown period. */
export function BudgetCharts({
  budget,
  period,
  filter,
}: {
  budget: Budget;
  /** The shown period; null for a Budget with no period, which shows no card. */
  period: BudgetPeriod | null;
  /** The Category filter picked on a breakdown row. */
  filter: BreakdownFilter;
}) {
  if (period === null) return null;
  return (
    <div className="flex flex-col gap-4">
      <Breakdown budget={budget} period={period} filter={filter} />
      <Trajectory budget={budget} period={period} />
    </div>
  );
}
