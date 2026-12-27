import { MoneyAmount } from '@/components/domain';
import type { CurrencyCode } from '@/domain';
import { cn } from 'cn';

import type { BreakdownRowModel } from '../model/breakdown-card';

/** One line per Category: name, entries, amount, share and limit. Rows stack their figures when narrow. */
export function BreakdownRows({
  rows,
  currency,
  activeKey,
  selectedKey,
  onSelect,
}: {
  rows: readonly BreakdownRowModel[];
  currency: CurrencyCode;
  activeKey: string | null;
  selectedKey: string | null;
  onSelect: (row: BreakdownRowModel) => void;
}) {
  return (
    <ul className="flex min-w-0 flex-1 flex-col divide-y">
      {rows.map((row) => {
        const className = cn(
          'flex flex-col gap-0.5 py-2 min-[928px]:flex-row min-[928px]:items-baseline min-[928px]:justify-between min-[928px]:gap-3',
          row.depth === 1 && 'ps-5',
        );
        const body = (
          <>
            <span className="flex min-w-0 items-center gap-2 font-medium">
              <span
                aria-hidden="true"
                className="size-3 shrink-0 rounded-full"
                style={{ backgroundColor: row.colour }}
              />
              <span className="truncate">{row.name}</span>
            </span>
            <span className="flex flex-wrap items-baseline gap-x-2 ps-5 text-sm text-muted-foreground min-[928px]:ps-0">
              <span>{row.entries}</span>
              <MoneyAmount value={row.amount} currency={currency} className="text-foreground" />
              {row.share !== null && <span>{`\u00b7 ${row.share}`}</span>}
              {row.limit !== null && <span>{row.limit}</span>}
            </span>
          </>
        );
        return (
          <li
            key={row.key}
            className={cn((row.key === activeKey || row.key === selectedKey) && 'bg-muted')}
          >
            {row.selectable ? (
              <button
                type="button"
                aria-pressed={row.key === selectedKey}
                onClick={() => {
                  onSelect(row);
                }}
                className={cn(className, 'w-full text-start')}
              >
                {body}
              </button>
            ) : (
              <div className={className}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
