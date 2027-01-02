/**
 * Auto-pay beside an ordinary edit that is still under way (QA facts R2-1, 1): the run has read the
 * bill of 45.00 due 5 Dec, the edit lands first, and today is 10 Dec.
 */
import type { AccountId, Entry } from '@/domain';
import { describe, expect, it } from 'vitest';

import { expectHeldBack, line, openBeside, withNeighbour } from './helpers/auto-pay-beside';
import { amountOf, bill, day } from './schedule-fixtures';

const rent = () => bill('e1', '2026-12-05', { title: 'Bill', amount: amountOf(4500) });

const paidAndNext = (
  title: string,
  amount: number,
  paidOn: string,
  account = 'default',
  next = '2027-01-05',
) =>
  withNeighbour(
    line(title, 'posted', amount, paidOn, { account }),
    line(title, 'scheduled', amount, next, { account }),
  );

const EDITS: { what: string; change: Partial<Entry>; stored: string[] }[] = [
  {
    what: 'the title',
    change: { title: 'Rent' },
    stored: paidAndNext('Rent', 4500, '2026-12-05'),
  },
  {
    what: 'the amount to 50.00',
    change: { amount: amountOf(5000) },
    stored: paidAndNext('Bill', 5000, '2026-12-05'),
  },
  {
    what: 'the Account',
    change: { accountId: 'sav' as AccountId },
    stored: paidAndNext('Bill', 4500, '2026-12-05', 'sav'),
  },
  {
    // SRS 02 §4.10.8: "this one only" keeps the Series where it was, so the next is 5 Jan.
    what: 'the Due date to 8 Dec, this one only',
    change: {
      dueOn: day('2026-12-08'),
      occurredOn: day('2026-12-08'),
      seriesOn: day('2026-12-05'),
    },
    stored: paidAndNext('Bill', 4500, '2026-12-08'),
  },
];

describe('an edit under way while Auto-pay runs', () => {
  it.each(EDITS)(
    'of $what: paid once in the same run with the new value',
    async ({ change, stored }) => {
      const app = await openBeside([rent()]);
      const answer = await app.beside(app.edit('e1', change));

      expectHeldBack(app);
      expect(answer).toEqual({ paid: 1, goalStops: 0 });
      expect(await app.money()).toEqual(stored);
      expect(await app.run()).toEqual({ paid: 0, goalStops: 0 });
      expect(await app.money()).toEqual(stored);
      expect(app.unsaved()).toBe(0);
    },
  );

  it('of the Due date to 20 Dec: not paid, not counted, and no next one', async () => {
    const app = await openBeside([rent()]);
    const answer = await app.beside(
      app.edit('e1', {
        dueOn: day('2026-12-20'),
        occurredOn: day('2026-12-20'),
        seriesOn: day('2026-12-05'),
      }),
    );
    const waiting = withNeighbour(line('Bill', 'scheduled', 4500, '2026-12-20'));

    // The edit landed first: every write of the run found the moved bill and left it.
    expect(app.writes.every((stored) => String(stored) === String(waiting))).toBe(true);
    expect(app.writes.length).toBeGreaterThan(1);
    expect(answer).toEqual({ paid: 0, goalStops: 0 });
    expect(await app.money()).toEqual(waiting);
    expect(await app.run()).toEqual({ paid: 0, goalStops: 0 });
    expect(await app.money()).toEqual(waiting);
    expect(app.unsaved()).toBe(0);
  });

  it('of nothing (twin): the first write of the run pays the bill as it was', async () => {
    const app = await openBeside([rent()]);
    const stored = paidAndNext('Bill', 4500, '2026-12-05');

    expect(await app.run()).toEqual({ paid: 1, goalStops: 0 });
    expect(app.writes).toEqual([stored]);
    expect(await app.run()).toEqual({ paid: 0, goalStops: 0 });
    expect(await app.money()).toEqual(stored);
    expect(app.unsaved()).toBe(0);
  });
});
