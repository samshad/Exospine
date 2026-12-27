import { describe, expect, it } from 'vitest';

import { forAll, type Random } from '../../../test/property';
import { civilDate, compareCivilDates, type CivilDate } from '../../dates/civil-date';
import { nextDueOn, occurrenceOn, type SeriesRule } from '../recurrence';

const UNITS = ['daily', 'weekly', 'monthly', 'yearly'] as const;

/** The last day of a month (`month` from 0), from the platform's calendar. */
const lastDay = (year: number, month: number) =>
  new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

function dateOf(year: number, month: number, dayOfMonth: number): CivilDate {
  const made = civilDate(year, month + 1, dayOfMonth);
  if (!made.ok) throw new Error(`no date ${String(year)}, ${String(month)}, ${String(dayOfMonth)}`);
  return made.value;
}

/** 1999 to 2405, so 2000 and 2400 (leap) and 2100 (not) are in; month ends come often. */
function anchorOf(r: Random) {
  const year = r.pick([2000, 2100, 2400, r.int(1999, 2405), r.int(1999, 2405)]);
  const month = r.pick([1, r.int(0, 11), r.int(0, 11)]);
  const end = lastDay(year, month);
  return { year, month, day: r.pick([end, r.int(1, end)]) };
}

/** Step `step` by the plain rule: days counted on, or months counted on and the day cut short. */
function plainStep(
  anchor: ReturnType<typeof anchorOf>,
  unit: (typeof UNITS)[number],
  every: number,
  seriesDay: number | null,
  step: number,
): string {
  const { year, month, day } = anchor;
  if (unit === 'daily' || unit === 'weekly') {
    const days = step * every * (unit === 'weekly' ? 7 : 1);
    return new Date(Date.UTC(year, month, day + days)).toISOString().slice(0, 10);
  }
  const months = year * 12 + month + step * every * (unit === 'yearly' ? 12 : 1);
  const [toYear, toMonth] = [Math.floor(months / 12), months % 12];
  const toDay = Math.min(seriesDay ?? day, lastDay(toYear, toMonth));
  return dateOf(toYear, toMonth, toDay);
}

describe('a Series, over random anchors and repeats', () => {
  it('steps forward by its own rule, and the next date after a step is the next step', () => {
    forAll(301, 500, (r) => {
      const parts = anchorOf(r);
      const anchor = dateOf(parts.year, parts.month, parts.day);
      const unit = r.pick(UNITS);
      const every = r.int(1, 24);
      const seriesDay = r.pick([null, 28, 29, 30, 31]);
      const moved = r.bool();
      // A moved Due date: the Series still counts from its Series date.
      const rule: SeriesRule = {
        dueOn: moved ? dateOf(2001, 0, 15) : anchor,
        seriesOn: moved ? anchor : null,
        repeatEvery: every,
        repeatUnit: unit,
        repeatEndOn: null,
        seriesDay,
      };
      const step = r.int(0, 100);
      const where = `${anchor} ${unit} every ${String(every)}, day ${String(seriesDay)}, step ${String(step)}`;

      const [here, next] = [occurrenceOn(rule, step), occurrenceOn(rule, step + 1)];
      if (here === null || next === null) throw new Error(`${where}: no date`);
      expect(here, where).toBe(
        step === 0 ? anchor : plainStep(parts, unit, every, seriesDay, step),
      );
      expect(next, where).toBe(plainStep(parts, unit, every, seriesDay, step + 1));
      expect(compareCivilDates(here, next), where).toBeLessThan(0);
      expect(nextDueOn(rule, here), where).toBe(next);
    });
  });
});
