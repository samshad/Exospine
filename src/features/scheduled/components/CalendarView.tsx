import { LoadError } from '@/components/domain';
import { Button } from '@/components/ui/button';
import { parseCivilDate } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { ENTRIES_LOAD_FAILED_TEXT } from '@/shared/lib/load-texts';
import { newEntryOnPath } from '@/shared/lib/new-entry-address';
import { Link, useLocation, useNavigate } from 'react-router';

import type { CalendarDayPage } from '../model/calendar-day';
import { CalendarGrid } from './CalendarGrid';
import { DayCard } from './DayCard';
import { MonthBar } from './MonthBar';

/** The Calendar page: header with New Entry on the selected day, the month bar and the grid. */
export function CalendarView({ page }: { page: CalendarDayPage }) {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Calendar</h1>
        <Button asChild>
          <Link to={newEntryOnPath(page.selected)} state={modalState(location)}>
            New Entry
          </Link>
        </Button>
      </header>
      {page.status === 'error' ? (
        <LoadError message={ENTRIES_LOAD_FAILED_TEXT} onRetry={page.retry} />
      ) : (
        <>
          <MonthBar
            month={page.month}
            chips={page.model.currencies}
            currency={page.model.currency}
            onPrevious={page.previousMonth}
            onNext={page.nextMonth}
            onToday={page.goToday}
            onPickMonth={page.pickMonth}
            onCurrency={page.selectCurrency}
          />
          <div
            onDoubleClick={(event) => {
              if (!(event.target instanceof Element)) return;
              const text = event.target.closest('button[aria-pressed]')?.getAttribute('data-date');
              const date = parseCivilDate(text ?? '');
              if (!date.ok) return;
              void navigate(newEntryOnPath(date.value), { state: modalState(location) });
            }}
          >
            <CalendarGrid
              model={page.model}
              today={page.today}
              selected={page.selected}
              onSelect={page.selectDay}
            />
          </div>
          <DayCard day={page.day} books={page.books} />
        </>
      )}
    </section>
  );
}
