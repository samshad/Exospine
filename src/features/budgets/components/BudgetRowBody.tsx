import { MoneyAmount, ProgressMeter, usePercentLabel } from '@/components/domain';

import { STATUS_TEXT } from '../model/budget-text';
import type { PlanBudgetRow } from '../model/plan-budgets';

/** The status of a row ("On track", "Over", "Reached"), once its totals have loaded. */
export function RowStatus({ row }: { row: PlanBudgetRow }) {
  const status = row.meter?.status ?? null;
  return status === null ? null : (
    <span className="text-sm text-muted-foreground">{STATUS_TEXT[status]}</span>
  );
}

/** The meter and the amount line of a row ("$480.00 left of $600.00", red once over); the one body Plan and Manage share. */
export function RowMeterBody({ row }: { row: PlanBudgetRow }) {
  const { meter } = row;
  const label = usePercentLabel(meter?.percent ?? null);
  if (meter === null) return null;
  return (
    <>
      <ProgressMeter
        ratio={meter.ratio}
        band={meter.band}
        warning={meter.warning}
        label={label}
        name={row.name}
      />
      <span className="text-sm">
        <MoneyAmount
          value={meter.lead}
          currency={row.currency}
          className={meter.red ? 'text-destructive' : ''}
        />{' '}
        {meter.word} <MoneyAmount value={row.amount} currency={row.currency} />
      </span>
    </>
  );
}
