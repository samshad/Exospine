import { Link } from 'react-router';

import { budgetPath } from '../model/budget-text';
import type { PlanBudgetRow } from '../model/plan-budgets';
import { RowMeterBody, RowStatus } from './BudgetRowBody';

/** One Budget: name and status, the meter full width, then the amount line; the row opens the detail. */
export function BudgetPlanRow({ row }: { row: PlanBudgetRow }) {
  return (
    <li>
      <Link
        to={budgetPath(row.id)}
        className="flex flex-col gap-1 rounded-lg border p-3 outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="min-w-0 font-medium wrap-anywhere">{row.name}</span>
          <RowStatus row={row} />
        </span>
        <RowMeterBody row={row} />
      </Link>
    </li>
  );
}

/** An archived Budget: its name only, opening the detail. */
export function ArchivedBudgetRow({ row }: { row: PlanBudgetRow }) {
  return (
    <li>
      <Link
        to={budgetPath(row.id)}
        className="flex rounded-lg border p-3 font-medium wrap-anywhere outline-none hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {row.name}
      </Link>
    </li>
  );
}
