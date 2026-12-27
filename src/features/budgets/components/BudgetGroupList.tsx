import type { BudgetGroup, PlanBudgetRow } from '../model/plan-budgets';
import { BudgetPlanRow } from './BudgetPlanRow';

/** Budget rows as a list. */
export function BudgetRows({ rows }: { rows: readonly PlanBudgetRow[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((row) => (
        <BudgetPlanRow key={row.id} row={row} />
      ))}
    </ul>
  );
}

/** Budget groups, each with its Book name as heading when the group has a title. */
export function BudgetGroupList({ groups }: { groups: readonly BudgetGroup[] }) {
  return groups.map((group) => (
    <div key={group.key} className="flex flex-col gap-2">
      {group.title !== null && (
        <h3 className="text-sm font-medium wrap-anywhere text-muted-foreground">{group.title}</h3>
      )}
      <BudgetRows rows={group.rows} />
    </div>
  ));
}
