import { describe, expect, it } from 'vitest';
import {
  finishScheduledSave,
  scheduleFields,
  utcMillis,
  type Entry,
  type ScheduleIntent,
} from '../..';
import { day, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { id } from './schedule-fixtures';

const monthly: ScheduleIntent = { choice: 'repeating', every: 1, unit: 'monthly', endOn: null };
const today = day('2026-12-16');
const ctx = {
  isNew: true,
  today,
  nextIds: [id('n1'), id('n2')],
  nextGroup: null,
  now: utcMillis(9_000),
  storedWasDoneSchedule: false,
};

describe('scheduleFields', () => {
  it('clears every schedule field for None, and the repeat for Upcoming (story 24)', () => {
    const stored = standardEntry({
      scheduleKind: 'repeating',
      dueOn: day('2027-01-05'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
    });
    expect(
      scheduleFields({ ...monthly, choice: 'none' }, { date: today, stored, move: null })
        .scheduleKind,
    ).toBeNull();
    const up = scheduleFields(
      { choice: 'upcoming', every: null, unit: null, endOn: null },
      { date: day('2027-01-05'), stored, move: null },
    );
    expect(up).toMatchObject({
      scheduleKind: 'upcoming',
      dueOn: '2027-01-05',
      repeatEvery: null,
      seriesOn: null,
    });
  });

  it('starts a Series at the date, keeping a 31st as the Series day', () => {
    const fields = scheduleFields(monthly, { date: day('2027-01-31'), stored: null, move: null });
    expect(fields).toMatchObject({
      dueOn: '2027-01-31',
      seriesOn: '2027-01-31',
      seriesDay: 31,
      repeatEvery: 1,
    });
  });

  it('restarts the Series at this Due Date when the repeat of a waiting Entry changes (story 31)', () => {
    const stored = standardEntry({
      status: 'scheduled',
      scheduleKind: 'repeating',
      dueOn: day('2027-02-10'),
      seriesOn: day('2027-01-05'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
    });
    const weekly: ScheduleIntent = {
      choice: 'repeating',
      every: 2,
      unit: 'weekly',
      endOn: day('2027-12-31'),
    };
    const fields = scheduleFields(weekly, { date: day('2027-02-10'), stored, move: null });
    expect(fields).toMatchObject({
      dueOn: '2027-02-10',
      seriesOn: '2027-02-10',
      repeatEvery: 2,
      repeatUnit: 'weekly',
      repeatEndOn: '2027-12-31',
    });
  });

  it('keeps the Series when only the date of a waiting Entry moves', () => {
    const stored = standardEntry({
      status: 'scheduled',
      scheduleKind: 'repeating',
      dueOn: day('2027-02-05'),
      seriesOn: day('2027-02-05'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
    });
    const fields = scheduleFields(monthly, { date: day('2027-02-08'), stored, move: 'only-this' });
    expect(fields).toMatchObject({ dueOn: '2027-02-08', seriesOn: '2027-02-05' });
  });
});

function draft(over: Partial<Entry>): Entry {
  return standardEntry({ id: id('e1'), ...over });
}

describe('finishScheduledSave', () => {
  it('saves a new Series dated after today as waiting, with its seriesId (story 11)', () => {
    const row = draft({
      occurredOn: day('2027-01-05'),
      ...scheduleFields(monthly, { date: day('2027-01-05'), stored: null, move: null }),
    });
    const done = finishScheduledSave([row], ctx);
    expect(done.rows[0]).toMatchObject({ status: 'scheduled', seriesId: 'e1' });
    expect(done.next).toEqual([]);
    expect(done.extraFields).toEqual(['status', 'seriesId']);
  });

  it.each([
    ['posted', null],
    ['posted', 's1'],
    ['scheduled', null],
  ] as const)('passes a %s Balance Correction through (series %s)', (status, seriesId) => {
    const row = draft({
      kind: 'balance-correction',
      status,
      seriesId,
      scheduleKind: 'repeating',
      dueOn: today,
      repeatEvery: 1,
      repeatUnit: 'monthly',
    });
    for (const isNew of [true, false]) {
      expect(finishScheduledSave([row], { ...ctx, isNew })).toEqual({
        rows: [row],
        next: [],
        extraFields: [],
      });
    }
  });

  it('saves a new Upcoming Entry waiting, with no Series', () => {
    const row = draft({
      occurredOn: day('2027-01-05'),
      scheduleKind: 'upcoming',
      dueOn: day('2027-01-05'),
    });
    const done = finishScheduledSave([row], ctx);
    expect(done.rows[0]).toMatchObject({ status: 'scheduled', seriesId: null });
  });

  it("keeps today's rent paid and makes next month waiting (story 12)", () => {
    const row = draft({
      occurredOn: today,
      ...scheduleFields(monthly, { date: today, stored: null, move: null }),
    });
    const done = finishScheduledSave([row], ctx);
    expect(done.rows[0]).toMatchObject({
      status: 'posted',
      seriesId: 'e1',
      nextOccurrenceCreated: true,
    });
    expect(done.next[0]).toMatchObject({
      id: 'n1',
      status: 'scheduled',
      dueOn: '2027-01-16',
      seriesId: 'e1',
      seriesOn: null,
    });
    expect(done.extraFields).toEqual(['seriesId', 'nextOccurrenceCreated']);
  });

  it('lets a paid Entry start repeating from the Entry itself (story 20)', () => {
    const paid = draft({ occurredOn: day('2026-11-30') });
    const row = {
      ...paid,
      ...scheduleFields(
        { ...monthly, choice: 'subscription' },
        { date: paid.occurredOn, stored: paid, move: null },
      ),
    };
    const done = finishScheduledSave([row], { ...ctx, isNew: false });
    expect(done.rows[0]?.status).toBe('posted');
    expect(done.next[0]?.dueOn).toBe('2026-12-30');
    expect(done.extraFields).toContain('seriesId');
  });

  it('writes nothing more for a stored waiting row or an edited paid occurrence', () => {
    const waiting = draft({
      status: 'scheduled',
      scheduleKind: 'repeating',
      dueOn: day('2027-02-05'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesId: 'e1',
    });
    expect(finishScheduledSave([waiting], { ...ctx, isNew: false })).toEqual({
      rows: [waiting],
      next: [],
      extraFields: [],
    });
    const unmade = { ...waiting, status: 'posted' as const, nextOccurrenceCreated: false };
    expect(finishScheduledSave([unmade], { ...ctx, isNew: false }).next).toEqual([]);
    const paid = { ...waiting, status: 'posted' as const, nextOccurrenceCreated: true };
    const done = finishScheduledSave([paid], { ...ctx, isNew: false });
    expect(done.next).toEqual([]);
    expect(done.extraFields).toEqual([]);
  });

  it('gives a stored waiting row its seriesId when it first repeats (stories 11, 24)', () => {
    const upcoming = draft({
      status: 'scheduled',
      scheduleKind: 'repeating',
      dueOn: day('2027-02-05'),
      repeatEvery: 1,
      repeatUnit: 'monthly',
      seriesId: null,
    });
    const done = finishScheduledSave([upcoming], { ...ctx, isNew: false });
    expect(done.rows[0]).toMatchObject({ status: 'scheduled', seriesId: 'e1' });
    expect(done.next).toEqual([]);
    expect(done.extraFields).toEqual(['seriesId']);
    const plain = { ...upcoming, scheduleKind: 'upcoming' as const, repeatEvery: null };
    expect(finishScheduledSave([plain], { ...ctx, isNew: false }).extraFields).toEqual([]);
  });

  it('makes both halves of a Transfer, with the next group', () => {
    const fields = scheduleFields(monthly, { date: today, stored: null, move: null });
    const from = draft({
      id: id('t1'),
      kind: 'transfer',
      transferGroup: 'g1',
      occurredOn: today,
      ...fields,
    });
    const to = draft({
      id: id('t2'),
      kind: 'transfer',
      transferGroup: 'g1',
      direction: 'inflow',
      occurredOn: today,
      ...fields,
    });
    const done = finishScheduledSave([from, to], { ...ctx, nextGroup: 'g2' });
    expect(done.rows.map((r) => r.seriesId)).toEqual(['t1', 't1']);
    expect(done.next.map((r) => [r.id, r.transferGroup])).toEqual([
      ['n1', 'g2'],
      ['n2', 'g2'],
    ]);
  });
});
