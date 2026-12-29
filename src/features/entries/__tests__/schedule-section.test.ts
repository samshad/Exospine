import { currencyRegistry } from '@/components/domain';
import { testEntry } from '@/db/testing';
import {
  type CivilDate,
  type CurrencyCode,
  DEFAULT_FORMATTING_SETTINGS,
  type Entry,
  HOME_BOOK_ID,
  type MinorUnits,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { initialNewForm } from '../model/entry-form';
import { scheduleSection, UPCOMING_SEED } from '../model/sections/schedule';
import type { SectionContext, SectionCore } from '../model/sections/section-model';

const TODAY = '2026-12-12' as CivilDate;
const cad = currencyRegistry.find('CAD' as CurrencyCode);
if (!cad.ok) throw new Error('CAD');
const ctx: SectionContext = {
  currency: cad.value,
  mainCurrency: null,
  currencyChoices: [],
  currencyByCode: () => cad.value,
  accounts: [],
  marks: { decimal: '.', thousands: ',' },
  settings: DEFAULT_FORMATTING_SETTINGS,
  today: TODAY,
};
const startCtx = { currencyByCode: () => undefined, today: TODAY, isCopy: false };
const coreOn = (date: string): SectionCore => ({
  form: 'entry',
  core: {
    ...initialNewForm({ today: TODAY, defaultAccountId: null, bookId: HOME_BOOK_ID }),
    occurredOn: date as CivilDate,
  },
});

const paid = (overrides: Partial<Entry> = {}): Entry =>
  testEntry({
    scheduleKind: 'repeating',
    dueOn: '2026-11-05' as CivilDate,
    seriesOn: '2026-10-05' as CivilDate,
    repeatEvery: 1,
    repeatUnit: 'monthly',
    ...overrides,
  });

describe('Schedule section', () => {
  it('starts a new Entry on None with every 1 month and all four choices', () => {
    const slice = scheduleSection.start(null, startCtx);
    expect(slice).toMatchObject({ choice: 'none', everyText: '1', unit: 'monthly', shown: 'all' });
    expect(slice.endOn).toBeNull();
  });

  it('opens a waiting Entry without None', () => {
    const waiting = paid({ status: 'scheduled', dueOn: '2027-01-05' as CivilDate });
    expect(scheduleSection.start(waiting, startCtx)).toMatchObject({
      choice: 'repeating',
      shown: 'waiting',
    });
  });

  it('keeps the Due Date and kind of a paid occurrence when it is edited (stories 21, 36)', () => {
    const occurrence = paid();
    const slice = scheduleSection.start(occurrence, startCtx);
    expect(slice.shown).toBe('hidden');
    // The Date edit is the paid date, never a new Due Date.
    expect(scheduleSection.patch(slice, coreOn('2026-12-01'), null, ctx)).toEqual({
      scheduleKind: 'repeating',
      dueOn: '2026-11-05',
      repeatEvery: 1,
      repeatUnit: 'monthly',
      repeatEndOn: null,
      seriesOn: '2026-10-05',
      seriesDay: null,
    });
    expect(scheduleSection.validate(slice, coreOn('2026-12-01'), ctx)).toEqual({});
  });

  it.each(['posted', 'scheduled'] as const)(
    'hides a %s Balance Correction and keeps its stored schedule',
    (status) => {
      const stored = paid({ kind: 'balance-correction', status });
      const slice = scheduleSection.start(stored, startCtx);
      expect(slice.shown).toBe('hidden');
      expect(scheduleSection.patch(slice, coreOn('2026-12-01'), null, ctx)).toEqual({
        scheduleKind: 'repeating',
        dueOn: '2026-11-05',
        repeatEvery: 1,
        repeatUnit: 'monthly',
        repeatEndOn: null,
        seriesOn: '2026-10-05',
        seriesDay: null,
      });
      expect(scheduleSection.question?.(slice, coreOn('2027-01-05'), stored)).toBeNull();
      // A Due Date hides a paid row by itself, so check one with no schedule too.
      const bare = testEntry({ kind: 'balance-correction', status });
      expect(scheduleSection.start(bare, startCtx).shown).toBe('hidden');
    },
  );

  it('offers a paid plain Entry None, Repeating and Subscription (O3)', () => {
    const plain = scheduleSection.start(testEntry(), startCtx);
    expect(plain).toMatchObject({ shown: 'posted', choice: 'none' });
    // Saving a plain Entry unchanged raises nothing and writes no schedule.
    expect(scheduleSection.validate(plain, coreOn('2026-12-01'), ctx)).toEqual({});
  });

  it('starts a Duplicate copy in all with its kind and repeat (story 54)', () => {
    const copy = testEntry({
      scheduleKind: 'subscription',
      repeatEvery: 2,
      repeatUnit: 'weekly',
      repeatEndOn: '2027-06-30' as CivilDate,
    });
    const slice = scheduleSection.start(copy, { ...startCtx, isCopy: true });
    expect(slice).toMatchObject({
      choice: 'subscription',
      everyText: '2',
      unit: 'weekly',
      endOn: '2027-06-30',
      shown: 'all',
    });
    // As a new Series: dated on the copy's date, not the source's Due Date.
    expect(scheduleSection.patch(slice, coreOn('2027-01-05'), null, ctx)).toMatchObject({
      scheduleKind: 'subscription',
      dueOn: '2027-01-05',
      seriesOn: '2027-01-05',
    });
  });

  it('refuses an Upcoming date of today or earlier, and a bad Every or end date', () => {
    const upcoming = UPCOMING_SEED;
    expect(scheduleSection.validate(upcoming, coreOn('2026-12-12'), ctx)).toEqual({
      schedule: 'Pick a date after today for an Upcoming entry.',
    });
    expect(scheduleSection.validate(upcoming, coreOn('2026-12-13'), ctx)).toEqual({});
    const series = { ...upcoming, choice: 'repeating' as const, everyText: '0' };
    expect(scheduleSection.validate(series, coreOn('2026-12-13'), ctx)).toEqual({
      schedule: 'Enter a repeat length of 1 or more',
    });
    const early = { ...series, everyText: '1', endOn: '2026-12-01' as CivilDate };
    expect(scheduleSection.validate(early, coreOn('2026-12-13'), ctx)).toEqual({
      schedule: 'The end date is before the start date',
    });
  });

  it('asks "Move which ones?" only when a waiting Series moves its date, with Go back safe', () => {
    const waiting = paid({
      status: 'scheduled',
      amount: 1200 as MinorUnits,
      dueOn: '2027-01-05' as CivilDate,
    });
    const slice = scheduleSection.start(waiting, startCtx);
    expect(scheduleSection.question?.(slice, coreOn('2027-01-05'), waiting)).toBeNull();
    const asked = scheduleSection.question?.(slice, coreOn('2027-01-08'), waiting);
    expect(asked).toMatchObject({
      title: 'Move which ones?',
      text: 'This entry repeats.',
      safe: 2,
    });
    expect(asked?.choices.map((choice) => choice.label)).toEqual([
      'Only this one',
      'This and later ones',
      'Go back',
    ]);
    // To Upcoming the Series ends: nothing to move.
    expect(
      scheduleSection.question?.({ ...slice, choice: 'upcoming' }, coreOn('2027-01-08'), waiting),
    ).toBeNull();
  });

  it('does not ask when the repeat changes with the date: the Series restarts (story 31)', () => {
    const waiting = paid({ status: 'scheduled', dueOn: '2027-01-05' as CivilDate });
    const slice = scheduleSection.start(waiting, startCtx);
    const longer = { ...slice, everyText: '2' };
    expect(scheduleSection.question?.(longer, coreOn('2027-01-08'), waiting)).toBeNull();
    expect(scheduleSection.question?.(slice, coreOn('2027-01-08'), waiting)).not.toBeNull();
  });

  it('starts fresh on None after Save & add another (story 18)', () => {
    const slice = scheduleSection.start(null, startCtx);
    expect(scheduleSection.next?.({ ...slice, choice: 'repeating' })).toEqual(slice);
  });
});
