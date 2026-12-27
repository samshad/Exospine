// A Category Limit that comes back takes the mode its Budget is in now (#700).
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  B1,
  B2,
  COFFEE,
  FOOD,
  limitRestoreDatabase,
  limitRow,
  PETS,
  WAYS,
} from './category-limits-back-setup';

const env = limitRestoreDatabase();

/** A switch, or another change of the Budget, as another press would have written it. */
const budgetSet = (column: 'limit_mode' | 'amount', value: string | number) => ({
  sql: `UPDATE budgets SET ${column} = ?, updated_at = updated_at + 1 WHERE id = 'b-1'`,
  params: [value],
});

describe.each(WAYS)('brought back by %s', (way) => {
  it('turns 300.00 into 75% after a switch to Percent', async () => {
    await env.seed([{ category: PETS, amount: 30000 }]);
    const group = await env.remove(PETS);
    await env.switchTo('percentage');
    await env.comeBack(way, group, PETS);
    expect(await env.limits()).toEqual([limitRow(B1, PETS, undefined, 7500)]);
    expect(await env.inBin()).toBe(0);
  });

  it('turns 75% into 300.00 after a switch to Amount', async () => {
    await env.seed([{ category: PETS, share: 7500 }], { [B1]: 'percentage' });
    const group = await env.remove(PETS);
    await env.switchTo('fixed');
    await env.comeBack(way, group, PETS);
    expect(await env.limits()).toEqual([limitRow(B1, PETS, 30000)]);
  });

  it('leaves the whole row of a live limit as it was', async () => {
    await env.seed([
      { category: FOOD, amount: 20000 },
      { category: COFFEE, amount: 5000 },
    ]);
    const group = await env.remove(COFFEE);
    await env.switchTo('percentage');
    const live = () =>
      env.database.client.query("SELECT * FROM budget_category_limits WHERE category_id = 'food'");
    const before = await live();
    await env.comeBack(way, group, COFFEE);
    expect(await live()).toEqual(before);
    expect(await env.limits()).toEqual([
      limitRow(B1, COFFEE, undefined, 2500),
      limitRow(B1, FOOD, undefined, 5000),
    ]);
  });

  it('gives each limit the form of its own Budget', async () => {
    await env.seed([
      { category: PETS, amount: 30000 },
      { budget: B2, category: PETS, amount: 10000 },
    ]);
    const group = await env.remove(PETS);
    await env.switchTo('percentage');
    await env.comeBack(way, group, PETS);
    expect(await env.limits()).toEqual([
      limitRow(B1, PETS, undefined, 7500),
      limitRow(B2, PETS, 10000),
    ]);
  });

  describe('with another write between the read and the write', () => {
    it('takes a switch that lands there', async () => {
      await env.seed([{ category: PETS, amount: 30000 }]);
      const group = await env.remove(PETS);
      env.between([budgetSet('limit_mode', 'percentage')]);
      await env.comeBack(way, group, PETS);
      expect(await env.limits()).toEqual([limitRow(B1, PETS, undefined, 7500)]);
      expect(await env.inBin()).toBe(0);
    });

    it('takes a new limit of the live main Category that lands there', async () => {
      await env.seed([
        { category: FOOD, amount: 20000 },
        { category: COFFEE, amount: 5000 },
      ]);
      const group = await env.remove(COFFEE);
      await env.switchTo('percentage');
      // Food goes from 200.00 to 100.00; no Budget row changes.
      env.between([
        {
          sql: `UPDATE budget_category_limits SET limit_share = 2500 WHERE category_id = 'food'`,
          params: [],
        },
      ]);
      await env.comeBack(way, group, COFFEE);
      expect(await env.limits()).toEqual([
        limitRow(B1, COFFEE, undefined, 5000),
        limitRow(B1, FOOD, undefined, 2500),
      ]);
      expect(await env.inBin()).toBe(0);
    });

    it('takes a new Budget amount that lands there', async () => {
      await env.seed([{ category: PETS, amount: 30000 }]);
      const group = await env.remove(PETS);
      await env.switchTo('percentage');
      env.between([budgetSet('amount', 60000)]);
      await env.comeBack(way, group, PETS);
      expect(await env.limits()).toEqual([limitRow(B1, PETS, undefined, 5000)]);
      expect(await env.inBin()).toBe(0);
    });
  });

  it('is refused whole when the Budget changes before every try', async () => {
    await env.seed([{ category: PETS, amount: 30000 }]);
    const group = await env.remove(PETS);
    env.between([budgetSet('amount', 40000)], 100);
    await act(() => expect(env.press(way, group, PETS)).rejects.toThrow());
    expect(await env.count("categories WHERE id = 'pets'")).toBe(0);
    expect(await env.limits()).toEqual([]);
    expect(await env.inBin()).toBe(1);
  });
});
