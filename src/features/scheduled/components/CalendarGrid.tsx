import type { CivilDate, CurrencyCode } from '@/domain';

import type { MonthModel } from '../model/calendar-month';
import { DayCell } from './DayCell';

const WEEKDAY_HEADS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** The month as seven columns, from the preferred first day; a cell never widens a column. */
export function CalendarGrid({
  model,
  today,
  selected,
  onSelect,
}: {
  model: MonthModel;
  today: CivilDate;
  selected: CivilDate;
  onSelect: (date: CivilDate) => void;
}) {
  const currency: CurrencyCode | null = model.currency;
  const heads = [
    ...WEEKDAY_HEADS.slice(model.weekStart),
    ...WEEKDAY_HEADS.slice(0, model.weekStart),
  ];
  return (
    <div className="flex flex-col gap-1">
      <ul aria-hidden className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {heads.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
      <ul className="grid grid-cols-7 gap-1">
        {model.cells.map((cell, index) =>
          cell === null ? (
            <li key={`blank-${String(index)}`} aria-hidden />
          ) : (
            <DayCell
              key={cell.date}
              cell={cell}
              currency={currency}
              today={today}
              selected={cell.date === selected}
              onSelect={onSelect}
            />
          ),
        )}
      </ul>
    </div>
  );
}
