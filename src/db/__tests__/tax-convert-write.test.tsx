/** The write of "Make it a tax payment" and its Undo (#706). */
import type { CivilDate, Entry } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  type ConvertApp,
  converted,
  expense,
  FILING,
  openConvert,
  withoutStamp,
} from './tax-convert-setup';

const make = async (app: ConvertApp, row: Entry) => {
  const result = await act(() => app.make({ entry: row, filingId: FILING }));
  if (result.kind !== 'made') throw new Error('not made');
  return result.undo;
};

describe('the stored row (#706)', () => {
  it.each<[string, Partial<Entry>]>([
    ['typed', { manualBudgetId: 'budget-1' }],
    ['imported', { note: 'imported line', timeOfDay: null }],
    ['paid one-time bill', { scheduleKind: 'upcoming', dueOn: '2026-04-30' as CivilDate }],
  ])(
    'of a %s expense changes in the listed columns only, and Undo restores it',
    async (_, over) => {
      const row = expense(over);
      const app = await openConvert(row);
      const before = await app.stored();
      const undo = await make(app, row);
      expect(withoutStamp(await app.stored())).toEqual(withoutStamp(converted(before)));
      await act(() => app.undo(undo));
      expect(withoutStamp(await app.stored())).toEqual(withoutStamp(before));
    },
  );
});

const CHANGES: readonly [string, string, string][] = [
  ['has tax', 'tax_amount = 5', 'has-tax'],
  ['is a Refund', "direction = 'inflow'", 'refund'],
  ['is in a Goal', "goal_id = 'g'", 'goal'],
  ['is in a Loan', "loan_id = 'l'", 'loan'],
  ['repeats', "schedule_kind = 'repeating', repeat_every = 1", 'repeating'],
  ['is a subscription', "schedule_kind = 'subscription'", 'subscription'],
  ['is not Posted', "status = 'scheduled'", 'not-posted'],
  ['is money in', "direction = 'inflow', category_id = NULL", 'money-in'],
  ['has amount 0', 'amount = 0', 'amount-zero'],
];

describe('a row that changed before the press (#706)', () => {
  it.each(CHANGES)('is refused when it %s, and stays', async (_, set, reason) => {
    const app = await openConvert();
    await app.run(`UPDATE entries SET ${set}`);
    const before = await app.stored();
    await expect(make(app, expense())).rejects.toMatchObject({ reason });
    expect(await app.stored()).toEqual(before);
  });

  it('is refused when it would not be a valid payment, and stays', async () => {
    const app = await openConvert();
    await app.run('UPDATE entries SET equivalent_amount = 5');
    const before = await app.stored();
    await expect(make(app, expense())).rejects.toMatchObject({ reason: 'changed' });
    expect(await app.stored()).toEqual(before);
  });

  it('is refused on a Closed Account, a gone filing, a new stamp, and when deleted', async () => {
    const app = await openConvert();
    for (const [sql, reason] of [
      ["UPDATE accounts SET is_closed = 1 WHERE id = 'biz'", 'account-closed'],
      ['UPDATE accounts SET is_closed = 0; DELETE FROM tax_filings', 'filing-gone'],
      ['UPDATE entries SET updated_at = updated_at + 1', 'changed'],
      ['DELETE FROM entries', 'changed'],
    ] as const) {
      for (const one of sql.split('; ')) await app.run(one);
      await expect(make(app, expense())).rejects.toMatchObject({ reason });
    }
    expect(await app.stored()).toBeUndefined();
  });
});

describe('a filed return of the expense’s own date (#706)', () => {
  const inFiled = expense({ occurredOn: '2026-03-15' as CivilDate });

  it('is asked about before anything is written; "Go back" leaves the row', async () => {
    const app = await openConvert(inFiled);
    const before = await app.stored();
    app.ask.mockImplementationOnce(async () => {
      expect(await app.stored()).toEqual(before);
      return false;
    });
    await expect(make(app, inFiled)).rejects.toThrow();
    expect(app.ask).toHaveBeenCalledOnce();
    expect(await app.stored()).toEqual(before);
  });
});

describe('Undo is refused whole (#706)', () => {
  it.each([
    ['the Category is gone', "DELETE FROM categories WHERE id = 'food'", 'link-gone'],
    ['the Budget is gone', 'DELETE FROM budgets', 'link-gone'],
    ['the payment was edited', 'UPDATE entries SET updated_at = updated_at + 1', 'changed'],
  ])('when %s', async (_, sql, reason) => {
    const row = expense({ manualBudgetId: 'budget-1' });
    const app = await openConvert(row);
    const undo = await make(app, row);
    await app.run(sql);
    const before = await app.stored();
    await expect(act(() => app.undo(undo))).rejects.toMatchObject({ reason });
    expect(await app.stored()).toEqual(before);
  });
});
