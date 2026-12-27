import { MoneyAmount } from '@/components/domain';
import { cn } from 'cn';
import { Link } from 'react-router';

import type { CashFlowRow } from '../model/cash-flow';
import type { CashFlowCardData } from '../model/cash-flow-view';
import { CashFlowViewToggle } from './CashFlowViewToggle';
import { DailyCashFlow } from './DailyCashFlow';

function Row({ row }: { row: CashFlowRow }) {
  const link = 'flex items-baseline gap-2 rounded-sm underline-offset-4 hover:underline';
  return (
    <li className="grid grid-cols-2 gap-x-3 gap-y-1 py-3 min-[600px]:grid-cols-[4rem_1fr_1fr_1fr] min-[600px]:items-baseline">
      <span className="col-start-1 row-start-1 font-semibold">{row.currency}</span>
      <Link to={row.incomeTo} className={cn(link, 'row-start-2 min-[600px]:row-start-1')}>
        <span className="text-sm text-muted-foreground">Income</span>
        <MoneyAmount value={row.income} currency={row.currency} compact />
      </Link>
      <Link to={row.expenseTo} className={cn(link, 'row-start-2 min-[600px]:row-start-1')}>
        <span className="text-sm text-muted-foreground">Expense</span>
        <MoneyAmount value={row.expense} currency={row.currency} compact />
      </Link>
      <span className="col-start-2 row-start-1 flex items-baseline justify-end gap-2 min-[600px]:col-start-auto">
        <span className="text-sm text-muted-foreground">Net</span>
        <MoneyAmount
          value={row.net}
          currency={row.currency}
          plusSign
          compact
          className="font-semibold"
        />
      </span>
    </li>
  );
}

/** The rows view: one line per currency. */
function CashFlowRows({ rows }: { rows: readonly CashFlowRow[] }) {
  return (
    <ul className="divide-y rounded-xl border bg-card px-4">
      {rows.map((row) => (
        <Row key={row.currency} row={row} />
      ))}
    </ul>
  );
}

/** "[Month] cash flow": the toggle, then one view; a blank block while loading. */
export function CashFlowCard({ data }: { data: CashFlowCardData }) {
  const { title, rows, view, onView, daily } = data;
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <CashFlowViewToggle view={view} onChange={onView} />
      {rows === undefined ? (
        <div className="h-[120px]" aria-hidden="true" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No income or spending this month.</p>
      ) : view === 'daily' ? (
        <DailyCashFlow daily={daily} />
      ) : (
        <CashFlowRows rows={rows} />
      )}
    </section>
  );
}
