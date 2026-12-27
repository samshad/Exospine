import { EntryRow, MoneyAmount } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { type Book, formatCivilDate } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { entryPath, newEntryOnPath } from '@/shared/lib/new-entry-address';
import { Link, useLocation, useNavigate } from 'react-router';

import type { DayCardData } from '../model/calendar-day';

/** The selected day: totals, its rows (a tap opens the Entry) and New Entry on that day. */
export function DayCard({ day, books }: { day: DayCardData; books: readonly Book[] }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { currency } = day;
  return (
    <section aria-label={day.label} className="flex flex-col gap-2 rounded-md border p-3">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col">
          <h2 className="font-semibold">{day.label}</h2>
          {currency !== null && (
            <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
              {day.income !== null && (
                <span className="flex gap-1">
                  Income <MoneyAmount value={day.income} currency={currency} />
                </span>
              )}
              {day.spending !== null && (
                <span className="flex gap-1">
                  Spending <MoneyAmount value={day.spending} currency={currency} />
                </span>
              )}
            </p>
          )}
        </div>
        <Button asChild>
          <Link
            to={newEntryOnPath(day.date)}
            state={modalState(location)}
            aria-label={`New Entry on ${formatCivilDate(day.date)}`}
          >
            New Entry
          </Link>
        </Button>
      </header>
      {day.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No entries recorded on this date.</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {day.rows.map((row) => (
            <li key={row.key}>
              <EntryRow
                entry={row.entry}
                accountName={row.pair === null ? row.accountName : ''}
                categoryName={row.pair === null ? row.categoryName : null}
                books={books}
                tagLabel={row.tag}
                {...(row.pair === null ? {} : { pair: row.pair })}
                onOpen={() => {
                  void navigate(entryPath(row.openId), { state: modalState(location) });
                }}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
