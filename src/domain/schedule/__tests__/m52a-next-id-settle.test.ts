// @vitest-environment node
import {
  idBaseOf,
  nextEntryId,
  nextGroupOf,
  nextIdOf,
  paymentIdOf,
  planResolution,
  settleNext,
  utcMillis,
  type EntryId,
  type NextStates,
} from '../..';
import { describe, expect, it } from 'vitest';
import { day, id, NOW, waiting, waitingTransfer } from './schedule-fixtures';

const fallback = () => 'fallback-rand';

describe('nextIdOf, idBaseOf, nextEntryId, nextGroupOf, paymentIdOf', () => {
  it('increments _n<number> and keeps non-_n numeric suffixes like _2024', () => {
    expect(idBaseOf('bill-1')).toBe('bill-1');
    expect(idBaseOf('bill-1_n1')).toBe('bill-1');
    expect(idBaseOf('bill-1_n42')).toBe('bill-1');
    expect(idBaseOf('imp_2024')).toBe('imp_2024');

    expect(nextIdOf('bill-1')).toBe('bill-1_n1');
    expect(nextIdOf('bill-1_n1')).toBe('bill-1_n2');
    expect(nextIdOf('bill-1_n9')).toBe('bill-1_n10');
    expect(nextIdOf('imp_2024')).toBe('imp_2024_n1');
    expect(nextIdOf('imp_2024_n1')).toBe('imp_2024_n2');
  });

  it('returns null past 64 characters and uses fallbackId in helpers', () => {
    const exact61 = 'a'.repeat(61); // + '_n1' = 64
    const exact62 = 'a'.repeat(62); // + '_n1' = 65
    expect(nextIdOf(exact61)).toBe(`${exact61}_n1`);
    expect(nextIdOf(exact62)).toBeNull();

    // Growing digits from _n9 (64 chars) to _n10 (65 chars) crosses the 64-char cap.
    const base61 = 'b'.repeat(61);
    expect(nextIdOf(`${base61}_n9`)).toBeNull();

    expect(nextEntryId(id(exact61), fallback)).toBe(`${exact61}_n1`);
    expect(nextEntryId(id(exact62), fallback)).toBe('fallback-rand');

    expect(nextGroupOf(null, fallback)).toBeNull();
    expect(nextGroupOf('tg-1', fallback)).toBe('tg-1_n1');
    expect(nextGroupOf('tg-1_n2', fallback)).toBe('tg-1_n3');
    expect(nextGroupOf(exact62, fallback)).toBe('fallback-rand');
  });

  it('builds <id>_p for paymentIdOf and returns null past 64 characters', () => {
    expect(paymentIdOf('inst-1')).toBe('inst-1_p');
    const exact62 = 'p'.repeat(62); // + '_p' = 64
    const exact63 = 'p'.repeat(63); // + '_p' = 65
    expect(paymentIdOf(exact62)).toBe(`${exact62}_p`);
    expect(paymentIdOf(exact63)).toBeNull();
  });
});

const basePlan = (stamp: 'now' | 'after-source') =>
  planResolution([waiting({ id: id('w1'), updatedAt: utcMillis(1_000) })], {
    action: 'pay',
    paidOn: day('2027-02-05'),
    amount: null,
    fromNowOn: false,
    fallbackId: fallback,
    stamp,
    now: NOW,
  });

describe('settleNext — Found for the next id table (Press vs Auto-pay)', () => {
  it.each(['now', 'after-source'] as const)(
    'row 1 (Nothing): pays and makes the next row (%s)',
    (stamp) => {
      const plan = basePlan(stamp);
      const settled = settleNext(plan, new Map(), stamp);
      expect(settled.next).toHaveLength(1);
      expect(settled.next[0]?.id).toBe('w1_n1');
      expect(settled.rows[0]?.nextOccurrenceCreated).toBe(true);
    },
  );

  it.each(['now', 'after-source'] as const)(
    'row 2 (Row is there): pays, leaves row as is, makes none, sets nextOccurrenceCreated (%s)',
    (stamp) => {
      const plan = basePlan(stamp);
      const states: NextStates = new Map([['w1_n1', { stored: true, markerAt: null }]]);
      const settled = settleNext(plan, states, stamp);
      expect(settled.next).toEqual([]);
      expect(settled.rows[0]?.nextOccurrenceCreated).toBe(true);
    },
  );

  it.each(['now', 'after-source'] as const)(
    'row 3 (Marker older than new row stamp): pays and makes the next row (%s)',
    (stamp) => {
      const plan = basePlan(stamp);
      const nextStamp = plan.next[0]?.updatedAt ?? NOW;
      const olderMarker = utcMillis(Number(nextStamp) - 1);
      const states: NextStates = new Map([['w1_n1', { stored: false, markerAt: olderMarker }]]);
      const settled = settleNext(plan, states, stamp);
      expect(settled.next).toHaveLength(1);
      expect(settled.next[0]?.id).toBe('w1_n1');
      expect(settled.next[0]?.updatedAt).toBe(nextStamp);
      expect(settled.rows[0]?.nextOccurrenceCreated).toBe(true);
    },
  );

  it.each([0, 500])(
    'row 4 (Press, marker at or after stamp, +%i ms): stamps paid and next above marker',
    (delta) => {
      const plan = basePlan('now');
      const nextStamp = Number(plan.next[0]?.updatedAt ?? NOW);
      const markerAt = utcMillis(nextStamp + delta);
      const states: NextStates = new Map([['w1_n1', { stored: false, markerAt }]]);
      const settled = settleNext(plan, states, 'now');
      const above = utcMillis(Number(markerAt) + 1);
      expect(settled.next).toHaveLength(1);
      expect(settled.next[0]?.updatedAt).toBe(above);
      expect(settled.next[0]?.createdAt).toBe(above);
      expect(settled.rows[0]?.updatedAt).toBe(above);
      expect(settled.rows[0]?.nextOccurrenceCreated).toBe(true);
    },
  );

  it.each([0, 500])(
    'row 4 (Auto-pay, marker at or after stamp, +%i ms): pays, makes none, sets nextOccurrenceCreated',
    (delta) => {
      const plan = basePlan('after-source');
      const nextStamp = Number(plan.next[0]?.updatedAt ?? utcMillis(1_001));
      const markerAt = utcMillis(nextStamp + delta);
      const states: NextStates = new Map([['w1_n1', { stored: false, markerAt }]]);
      const settled = settleNext(plan, states, 'after-source');
      expect(settled.next).toEqual([]);
      expect(settled.rows[0]?.nextOccurrenceCreated).toBe(true);
    },
  );

  it('settles both halves of a Transfer as one', () => {
    const halves = waitingTransfer('tg', { updatedAt: utcMillis(2_000) });
    const pressPlan = planResolution(halves, {
      action: 'pay',
      paidOn: day('2027-02-05'),
      amount: null,
      fromNowOn: false,
      fallbackId: fallback,
      stamp: 'now',
      now: NOW,
    });
    expect(pressPlan.next.map((r) => r.id)).toEqual(['tg-out_n1', 'tg-in_n1']);
    expect(pressPlan.next.map((r) => r.transferGroup)).toEqual(['tg_n1', 'tg_n1']);

    // Stored on one half suppresses both next halves.
    const storedOne: NextStates = new Map([['tg-in_n1', { stored: true, markerAt: null }]]);
    const settledStored = settleNext(pressPlan, storedOne, 'now');
    expect(settledStored.next).toEqual([]);
    expect(settledStored.rows.every((r) => r.nextOccurrenceCreated)).toBe(true);

    // Marker >= stamp on one half lifts BOTH paid halves and BOTH next halves on Press.
    const markerAt = utcMillis(9_000);
    const markedOne: NextStates = new Map([['tg-in_n1', { stored: false, markerAt }]]);
    const settledPress = settleNext(pressPlan, markedOne, 'now');
    expect(settledPress.next.map((r) => r.updatedAt)).toEqual([9_001, 9_001]);
    expect(settledPress.rows.map((r) => r.updatedAt)).toEqual([9_001, 9_001]);

    // Same marker on Auto-pay drops BOTH next halves.
    const autoPlan = planResolution(halves, {
      action: 'pay',
      paidOn: day('2027-02-05'),
      amount: null,
      fromNowOn: false,
      fallbackId: fallback,
      stamp: 'after-source',
      now: NOW,
    });
    const settledAuto = settleNext(autoPlan, markedOne, 'after-source');
    expect(settledAuto.next).toEqual([]);
    expect(settledAuto.rows.every((r) => r.nextOccurrenceCreated)).toBe(true);
  });
});

export type { EntryId };
