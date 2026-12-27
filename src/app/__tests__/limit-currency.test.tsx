/** A Budget changes its currency: a Category Limit keeps its number, not its Minor Units (#700). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  changeCurrency,
  openPlan,
  rename,
  storedCurrency,
  storedLimit,
} from './helpers/limit-currency';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const amountOf = async (app: Awaited<ReturnType<typeof openPlan>>) =>
  (await storedLimit(app))?.limit_amount;

it('300.00 CAD becomes 300 yen', async () => {
  const app = await openPlan(30000);
  await changeCurrency(app, 'JPY', '400');
  expect(await storedCurrency(app)).toBe('JPY');
  expect(await amountOf(app)).toBe(300);
});

it('300 yen becomes 300.00 again on the way back to CAD', async () => {
  const app = await openPlan(30000);
  await changeCurrency(app, 'JPY', '400');
  const yen = await amountOf(app);
  await changeCurrency(app, 'CAD', '400.00');
  expect(await storedCurrency(app)).toBe('CAD');
  expect([yen, await amountOf(app)]).toEqual([300, 30000]);
});

it('300.00 CAD becomes 300.000 dinars (three decimals), and back', async () => {
  const app = await openPlan(30000);
  await changeCurrency(app, 'KWD', '400.000');
  expect(await storedCurrency(app)).toBe('KWD');
  const dinars = await amountOf(app);
  await changeCurrency(app, 'CAD', '400.00');
  expect([dinars, await amountOf(app)]).toEqual([300000, 30000]);
});

it('a change to a currency with the same decimals leaves the limit alone', async () => {
  const app = await openPlan(30000);
  const before = await storedLimit(app);
  await changeCurrency(app, 'USD', '400.00');
  expect(await storedCurrency(app)).toBe('USD');
  expect(await storedLimit(app)).toEqual(before);
});

it('a share is the same after a currency change', async () => {
  const app = await openPlan(null, 7500, { limitMode: 'percentage' });
  const before = await storedLimit(app);
  await changeCurrency(app, 'JPY', '400');
  expect(await storedCurrency(app)).toBe('JPY');
  expect(await storedLimit(app)).toEqual(before);
});

it('a save without a currency change writes no limit', async () => {
  const app = await openPlan(30000);
  const before = await storedLimit(app);
  await rename(app, 'Zed Plan two');
  expect(await app.query('SELECT name FROM budgets')).toEqual([{ name: 'Zed Plan two' }]);
  expect(await storedLimit(app)).toEqual(before);
});
