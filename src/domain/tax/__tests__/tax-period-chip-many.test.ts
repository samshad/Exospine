/**
 * The Tax Chip against the status of the period it opens, over many made-up persons. The Books with
 * tax come from the days of the Entries, by this file's own lines.
 */
import { describe, expect, it } from 'vitest';

import {
  addDays,
  addMonths,
  civilDateParts,
  daysInMonth,
  openingTaxPeriod,
  periodOf,
  quarterOf,
  returnBooks,
  startOfMonth,
  taxBookIds,
  taxPeriodChip,
  taxPeriodChipTarget,
  taxPeriodStatus,
  type Book,
  type CivilDate,
  type TaxBookPick,
  type TaxFiling,
  type TaxTotalsGroup,
} from '../..';
import { book } from '../../recently-deleted/__tests__/fixtures';
import { filing } from './tax-filing-fixture';
import { date, g, home, income } from './tax-period-fixtures';

const SEED = 632;
const PERSONS = 2000;

/** A small seeded generator (mulberry32): the same persons on every run. */
function generator(seed: number) {
  let state = seed;
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = (count: number): number => Math.floor(next() * count);
  return { next, upTo };
}
type Random = ReturnType<typeof generator>;

const FIRST_DAY = date('2025-01-01');
const DAYS_IN_A_YEAR = 365;

/** A day from the first of the two years up to `today`. */
function dayUpTo(random: Random, today: CivilDate): CivilDate {
  let days = random.upTo(2 * DAYS_IN_A_YEAR);
  while (addDays(FIRST_DAY, days) > today) days = random.upTo(2 * DAYS_IN_A_YEAR);
  return addDays(FIRST_DAY, days);
}

/** A month, two months, a quarter, a year or odd dates, beginning by `start`. */
function datesOf(random: Random, start: CivilDate): readonly [CivilDate, CivilDate] {
  const shape = random.upTo(5);
  if (shape === 0) return [startOfMonth(start), addDays(addMonths(startOfMonth(start), 1), -1)];
  if (shape === 1) return [startOfMonth(start), addDays(addMonths(startOfMonth(start), 2), -1)];
  if (shape === 4) return [start, addDays(start, 1 + random.upTo(90))];
  const named = shape === 2 ? quarterOf(start) : periodOf('year', start);
  return named.from === null ? [start, start] : [named.from, named.to];
}

function personOf(random: Random) {
  const today = addDays(date('2026-01-01'), random.upTo(DAYS_IN_A_YEAR));
  const business = Array.from({ length: 1 + random.upTo(4) }, (_, i) =>
    book(`b${String(i + 1)}`, { sortOrder: i + 1, isArchived: random.next() < 0.2 }),
  );
  const anyBook = (): Book => business[random.upTo(business.length)] ?? home;
  const entries = Array.from({ length: random.upTo(9) }, () => ({
    bookId: anyBook().id,
    day: dayUpTo(random, today),
    tax: 1 + random.upTo(900),
    isIncome: random.next() < 0.7,
  }));
  const filings: TaxFiling[] = Array.from({ length: random.upTo(9) }, (_, i) => {
    const [from, to] = datesOf(random, dayUpTo(random, today));
    return filing(`f${String(i)}`, from, to, {
      bookId: random.next() < 0.4 ? null : anyBook().id,
      taxLabel: random.next() < 0.2 ? 'A' : null,
    });
  });
  const picks: readonly TaxBookPick[] = [
    'all',
    'business',
    ...business.filter((b) => !b.isArchived).map((b) => b.id),
  ];
  const pick = picks[random.upTo(picks.length)] ?? 'all';
  return { today, pick, books: [home, ...business], entries, filings };
}
type Person = ReturnType<typeof personOf>;

const groupsOf = ({ entries }: Person): TaxTotalsGroup[] =>
  entries.map(({ bookId, day, tax, isIncome }) =>
    g({
      ...(isIncome ? income : {}),
      bookId,
      month: startOfMonth(day),
      amount: tax * 10,
      tax,
    }),
  );

const openingOf = (person: Person, pick: TaxBookPick, taxed = groupsOf(person)) =>
  openingTaxPeriod({
    filings: person.filings,
    taxed,
    pick,
    books: person.books,
    today: person.today,
  });

/**
 * Whether the chip's period is a stepped one. Old tax makes a Book count in any period, so alone
 * with it the Book opens on its next period; any other period of the chip was stepped to.
 */
function isStepped(person: Person): boolean {
  const { bookId, period } = openingOf(person, person.pick);
  if (bookId === null) return false;
  const old = g({ bookId, month: date('2000-01-01'), amount: 10, tax: 1 });
  const next = openingOf(person, bookId, [...groupsOf(person), old]).period;
  return next.from !== period.from || next.to !== period.to;
}

/** What is wrong with a person's chip, and what the chip was about. */
function check(person: Person) {
  const { today, pick, books, entries, filings } = person;
  const opening = openingOf(person, pick);
  const target = taxPeriodChipTarget(opening, pick);
  const faults: string[] = [];
  const { from, to } = opening.period;
  // 4: the period never begins after today, and it is always whole months.
  if (from === null || from > today) faults.push('4: begins after today');
  else {
    const end = civilDateParts(to);
    if (civilDateParts(from).day !== 1 || end.day !== daysInMonth(end.year, end.month)) {
      faults.push('4: not whole months');
    }
  }
  if (target === null) {
    if (opening.bookId !== null) faults.push('no chip for a Book that counts');
    return { faults, chip: null, isNamed: false };
  }
  const last = target.period.to ?? today;
  const ids = taxBookIds(target.pick, books);
  const groups = groupsOf(person).filter(
    (group) => group.month >= (target.period.from ?? today) && group.month <= last,
  );
  const chip = taxPeriodChip({
    target,
    books,
    filings,
    taxed: groupsOf(person),
    groups: groups.filter((group) => ids.includes(group.bookId)),
    today,
  });
  // 1: the status of the period and pick that the link opens.
  const taxedBooks = [...new Set(entries.filter((e) => e.day <= last).map((e) => e.bookId))];
  const status = taxPeriodStatus({
    period: target.period,
    pick: target.pick,
    books,
    filings,
    taxedBooks,
  });
  if (chip.status !== status) faults.push(`1: ${chip.status}, the report says ${status}`);
  // 2: "filed" exactly when the opening says so.
  if ((chip.status === 'filed') !== opening.filed) faults.push('2: filed and opening differ');
  // 3: a name only when two Books differ, and the chip opens that Book.
  const inView = returnBooks(pick, books);
  if (target.bookId !== null) {
    if (!opening.differs || inView.length < 2) faults.push('3: named though no two differ');
    if (target.pick !== target.bookId || !inView.includes(target.bookId)) {
      faults.push('3: opens another Book');
    }
  }
  // With no filing for all Books, a Book answers alone as it does among the others, so the chip
  // has a name exactly when two Books that count somewhere answer differently.
  if (filings.every((f) => f.bookId !== null)) {
    const alone = inView
      .map((id) => openingOf(person, id))
      .filter((own) => own.bookId !== null)
      .map((own) => `${String(own.period.from)} ${String(own.period.to)} ${String(own.filed)}`);
    const differ = new Set(alone).size > 1;
    if (target.bookId !== null && !differ) {
      faults.push('3: named though the Books agree one by one');
    }
    if (target.bookId === null && differ) {
      faults.push('3: no name though the Books differ one by one');
    }
  }
  return { faults, chip, isNamed: target.bookId !== null };
}

describe('the Tax Chip over many filings', () => {
  it(`agrees with the report for ${String(PERSONS)} persons`, () => {
    const random = generator(SEED);
    const met = { named: 0, filed: 0, 'partly-filed': 0, none: 0, stepped: 0 };
    for (let number = 0; number < PERSONS; number += 1) {
      const person = personOf(random);
      const { faults, chip, isNamed } = check(person);
      if (faults.length > 0) {
        const whole = JSON.stringify(person);
        throw new Error(
          `seed ${String(SEED)}, person ${String(number)}: ${faults.join('; ')}\n${whole}`,
        );
      }
      if (chip === null) continue;
      met[chip.status] += 1;
      if (isNamed) met.named += 1;
      if (isStepped(person)) met.stepped += 1;
    }
    for (const [name, count] of Object.entries(met)) expect(count, name).toBeGreaterThan(0);
  });
});
