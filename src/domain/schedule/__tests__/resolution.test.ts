import { describe, expect, it } from 'vitest';
import {
  autoPaidOn,
  editorPaidOn,
  minorUnits,
  planResolution,
  utcMillis,
  type Entry,
  type MinorUnits,
} from '../..';
import { day, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { id } from './schedule-fixtures';

const amount = (n: number): MinorUnits => {
  const r = minorUnits(n);
  if (!r.ok) throw new Error('fixture');
  return r.value;
};

function rent(over: Partial<Entry> = {}): Entry {
  return standardEntry({
    id: id('rent1'),
    status: 'scheduled',
    scheduleKind: 'repeating',
    occurredOn: day('2027-02-05'),
    dueOn: day('2027-02-05'),
    seriesOn: day('2027-02-05'),
    seriesId: 'rent1',
    repeatEvery: 1,
    repeatUnit: 'monthly',
    ...over,
  });
}

const base = {
  action: 'pay' as const,
  paidOn: day('2027-02-01'),
  amount: null,
  fromNowOn: false,
  nextIds: [id('rent2'), id('rent3')],
  nextGroup: null,
  now: utcMillis(5_000),
};

describe('planResolution', () => {
  it('posts the row on the paid date and keeps its Due Date (stories 35, 36)', () => {
    const plan = planResolution([rent()], base);
    expect(plan.rows[0]).toMatchObject({
      status: 'posted',
      occurredOn: '2027-02-01',
      dueOn: '2027-02-05',
      nextOccurrenceCreated: true,
    });
    expect(plan.before).toEqual([rent()]);
  });

  it('makes the next occurrence in the same Series, due a month on (story 41)', () => {
    const { next } = planResolution([rent()], base);
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({
      id: 'rent2',
      status: 'scheduled',
      dueOn: '2027-03-05',
      occurredOn: '2027-03-05',
      seriesId: 'rent1',
      seriesOn: null,
      nextOccurrenceCreated: false,
      repeatUnit: 'monthly',
    });
  });

  it('skips the row on its due date and still makes the next one (story 41)', () => {
    const plan = planResolution([rent()], { ...base, action: 'skip' });
    expect(plan.rows[0]).toMatchObject({
      status: 'skipped',
      occurredOn: '2027-02-05',
      dueOn: '2027-02-05',
      nextOccurrenceCreated: true,
    });
    expect(plan.next[0]?.dueOn).toBe('2027-03-05');
  });

  it('counts the next from the Series date after an "Only this one" move (story 28)', () => {
    const earlier = rent({ dueOn: day('2027-01-30') });
    const later = rent({ dueOn: day('2027-02-08') });
    expect(planResolution([earlier], base).next[0]?.dueOn).toBe('2027-03-05');
    expect(planResolution([later], base).next[0]?.dueOn).toBe('2027-03-05');
  });

  it('makes no next after the end date (story 42)', () => {
    const last = rent({ repeatEndOn: day('2027-02-28') });
    const plan = planResolution([last], base);
    expect(plan.next).toEqual([]);
    expect(plan.rows[0]?.nextOccurrenceCreated).toBe(false);
  });

  it('makes no next for Upcoming, or when one was already made', () => {
    const upcoming = rent({ scheduleKind: 'upcoming', repeatEvery: null, repeatUnit: null });
    expect(planResolution([upcoming], base).next).toEqual([]);
    expect(planResolution([rent({ nextOccurrenceCreated: true })], base).next).toEqual([]);
  });

  it('settles both Transfer halves together and makes both next halves (story 43)', () => {
    const from = rent({ id: id('t1'), kind: 'transfer', transferGroup: 'g1' });
    const to = rent({ id: id('t2'), kind: 'transfer', transferGroup: 'g1', direction: 'inflow' });
    const plan = planResolution([from, to], { ...base, nextGroup: 'g2' });
    expect(plan.rows.map((r) => r.status)).toEqual(['posted', 'posted']);
    expect(plan.next.map((r) => [r.id, r.transferGroup, r.direction])).toEqual([
      ['rent2', 'g2', 'outflow'],
      ['rent3', 'g2', 'inflow'],
    ]);
  });

  it('keeps the planned amount for later ones, or takes the paid one from now on (story 39)', () => {
    const paid = amount(1500);
    const only = planResolution([rent()], { ...base, amount: paid });
    expect(only.rows[0]?.amount).toBe(paid);
    expect(only.next[0]?.amount).toBe(rent().amount);
    const from = planResolution([rent()], { ...base, amount: paid, fromNowOn: true });
    expect(from.next[0]?.amount).toBe(paid);
  });

  it('gives both Transfer halves the paid amount; later ones keep the plan unless from now on', () => {
    const from = rent({ id: id('t1'), kind: 'transfer', transferGroup: 'g1' });
    const to = rent({ id: id('t2'), kind: 'transfer', transferGroup: 'g1', direction: 'inflow' });
    const paid = amount(1500);
    const only = planResolution([from, to], { ...base, amount: paid });
    expect(only.rows.map((r) => r.amount)).toEqual([paid, paid]);
    expect(only.next.map((r) => r.amount)).toEqual([from.amount, to.amount]);
    const later = planResolution([from, to], { ...base, amount: paid, fromNowOn: true });
    expect(later.next.map((r) => r.amount)).toEqual([paid, paid]);
  });

  it('gives later ones every planned amount column, and the paid row its own (story 39)', () => {
    const planned = rent({
      taxRateId: 'gst',
      taxAmount: amount(57),
      equivalentAmount: amount(900),
      equivalentCurrency: 'USD' as Entry['equivalentCurrency'],
    });
    const edited = { ...planned, taxAmount: amount(95), equivalentAmount: amount(1500) };
    const paid = amount(2000);
    const plan = planResolution([edited], { ...base, amount: paid, planned: [planned] });
    expect(plan.rows[0]).toMatchObject({ amount: paid, taxAmount: 95, equivalentAmount: 1500 });
    expect(plan.next[0]).toMatchObject({
      amount: planned.amount,
      taxAmount: 57,
      equivalentAmount: 900,
      equivalentCurrency: 'USD',
      taxRateId: 'gst',
    });
    const from = planResolution([edited], {
      ...base,
      amount: paid,
      fromNowOn: true,
      planned: [planned],
    });
    expect(from.next[0]).toMatchObject({ amount: paid, taxAmount: 95, equivalentAmount: 1500 });
  });

  it('keeps an edited tax or Equivalent on the paid row only when the amount is unchanged', () => {
    const planned = rent({
      taxRateId: 'gst',
      taxAmount: amount(57),
      equivalentAmount: amount(900),
    });
    const edited = { ...planned, taxRateId: null, taxAmount: amount(95), equivalentAmount: null };
    const plan = planResolution([edited], { ...base, planned: [planned] });
    expect(plan.rows[0]).toMatchObject({ taxRateId: null, taxAmount: 95, equivalentAmount: null });
    expect(plan.next[0]).toMatchObject({ taxRateId: 'gst', taxAmount: 57, equivalentAmount: 900 });
    const from = rent({
      id: id('t1'),
      kind: 'transfer',
      transferGroup: 'g1',
      equivalentAmount: amount(900),
    });
    const to = { ...from, id: id('t2'), direction: 'inflow' as const };
    const editedHalves = [from, to].map((r) => ({ ...r, equivalentAmount: amount(1200) }));
    const both = planResolution(editedHalves, { ...base, nextGroup: 'g2', planned: [from, to] });
    expect(both.rows.map((r) => r.equivalentAmount)).toEqual([1200, 1200]);
    expect(both.next.map((r) => r.equivalentAmount)).toEqual([900, 900]);
  });

  it('skips with the stored amount, tax and Equivalent, not the edited ones (story 41)', () => {
    const saved = rent({ taxRateId: 'gst', taxAmount: amount(57), equivalentAmount: amount(900) });
    const edited = {
      ...saved,
      amount: amount(1700),
      taxAmount: amount(95),
      equivalentAmount: amount(1500),
    };
    const plan = planResolution([edited], {
      ...base,
      action: 'skip',
      amount: amount(1700),
      planned: [saved],
    });
    expect(plan.rows[0]).toMatchObject({
      status: 'skipped',
      amount: saved.amount,
      taxAmount: 57,
      equivalentAmount: 900,
    });
    const none = planResolution([edited], { ...base, action: 'skip' });
    expect(none.rows[0]).toMatchObject({ amount: edited.amount, taxAmount: 95 });
  });

  it('skips on the saved due date even when the Date field was edited (story 41)', () => {
    const saved = rent();
    const edited = { ...saved, occurredOn: day('2027-02-09') };
    const plan = planResolution([edited], { ...base, action: 'skip', planned: [saved] });
    expect(plan.rows[0]).toMatchObject({ status: 'skipped', occurredOn: '2027-02-05' });
    const paid = planResolution([edited], { ...base, planned: [saved] });
    expect(paid.rows[0]?.occurredOn).toBe('2027-02-01');
  });
});

describe('paid dates', () => {
  it('uses the Date field, or today when it is later (Q10)', () => {
    expect(editorPaidOn(day('2027-02-01'), day('2027-02-03'))).toBe('2027-02-01');
    expect(editorPaidOn(day('2027-02-09'), day('2027-02-03'))).toBe('2027-02-03');
  });

  it('auto-pays on the Due Date only when "original day" is on', () => {
    expect(autoPaidOn(day('2027-02-01'), day('2027-02-03'), true)).toBe('2027-02-01');
    expect(autoPaidOn(day('2027-02-01'), day('2027-02-03'), false)).toBe('2027-02-03');
  });
});
