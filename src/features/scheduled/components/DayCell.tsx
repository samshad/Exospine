import { MoneyAmount } from '@/components/domain';
import {
  type CivilDate,
  type CurrencyCode,
  formatLongDate,
  civilDateParts,
  INCOME_TEXT,
  type TotalAmount,
} from '@/domain';
import { SPENDING_TEXT } from '@/shared/lib/common-texts';
import { entryPath } from '@/shared/lib/new-entry-address';
import { modalState } from '@/shared/lib/modal-route';
import { cn } from 'cn';
import { Link, useLocation } from 'react-router';

import type { DayCellData } from '../model/calendar-month';

interface DayCellProps {
  cell: DayCellData;
  currency: CurrencyCode | null;
  today: CivilDate;
  selected: boolean;
  onSelect: (date: CivilDate) => void;
}

/**
 * An amount line that is whole or not shown. The box is one line tall and clips; the leading zero-width item
 * lets a line too wide for the cell wrap into the clipped part, so digits are never cut (the day card has them).
 */
function AmountLine({
  label,
  value,
  currency,
}: {
  label: string;
  value: TotalAmount;
  currency: CurrencyCode;
}) {
  return (
    <span className="flex h-4 w-full flex-wrap overflow-hidden">
      <span aria-hidden className="h-4 w-0 shrink-0" />
      <span className="flex gap-1 whitespace-nowrap">
        {label} <MoneyAmount value={value} currency={currency} />
      </span>
    </span>
  );
}

/** One day: tap to select; its Planned items link to their stored waiting Entry. */
export function DayCell({ cell, currency, today, selected, onSelect }: DayCellProps) {
  const location = useLocation();
  const isToday = cell.date === today;
  return (
    <li
      className={cn(
        'flex min-h-20 min-w-0 flex-col rounded-md border p-1 text-xs',
        isToday && 'bg-accent',
        selected && 'ring-2 ring-primary',
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        data-date={cell.date}
        aria-current={isToday ? 'date' : undefined}
        className="flex w-full min-w-0 flex-col items-start text-left"
        onClick={() => {
          onSelect(cell.date);
        }}
      >
        <span className="sr-only">{formatLongDate(cell.date)}</span>
        <span aria-hidden className={cn('font-semibold', isToday && 'text-primary')}>
          {civilDateParts(cell.date).day}
        </span>
        {currency !== null && cell.income !== null && (
          <AmountLine label={INCOME_TEXT} value={cell.income} currency={currency} />
        )}
        {currency !== null && cell.spending !== null && (
          <AmountLine label={SPENDING_TEXT} value={cell.spending} currency={currency} />
        )}
        {cell.transfer && <span className="w-full truncate text-muted-foreground">Transfer</span>}
        {cell.foreign && (
          <span className="w-full truncate text-muted-foreground">Foreign currency</span>
        )}
      </button>
      {cell.planned.map((item) => (
        <Link
          key={item.id}
          to={entryPath(item.id)}
          state={modalState(location)}
          aria-label={`Planned ${item.title}`.trim()}
          className="truncate text-primary underline"
        >
          Planned
        </Link>
      ))}
    </li>
  );
}
