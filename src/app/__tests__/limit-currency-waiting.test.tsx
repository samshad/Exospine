/**
 * A currency change and a Category Limit that wait together: the order they land in, a save sent
 * twice, and what the person is told (#700).
 */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import {
  type App,
  changeCurrency,
  openPlan,
  PETS,
  rename,
  storedCurrency,
  storedLimit,
  typeLimit,
} from './helpers/limit-currency';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const NOT_SAVED = "Couldn't save Zed Pets. Nothing was changed.";

/** The limit typed as 75 is stored as 75 yen, or the person is told that it was not saved. */
async function storedOrTold(app: App) {
  const amount = (await storedLimit(app))?.limit_amount;
  const told = screen.queryAllByText(NOT_SAVED).length;
  expect([amount === 75, told]).toEqual(told === 0 ? [true, 0] : [false, 1]);
}

it('a currency save sent again after a lost answer scales the limit once', async () => {
  const app = await openPlan(30000);
  app.loseAnswer();
  await changeCurrency(app, 'JPY', '400');
  await app.retry();
  await app.retry();
  expect(app.unsaved()).toBe(0);
  expect(await storedCurrency(app)).toBe('JPY');
  expect((await storedLimit(app))?.limit_amount).toBe(300);
});

it('a limit and then a currency change wait: the limit lands first, as 75 yen', async () => {
  const app = await openPlan(30000);
  app.refuse();
  await typeLimit(app, '75');
  await screen.findByText(KEPT_LINE);
  await changeCurrency(app, 'JPY', '400');
  await app.mend();
  await app.settle();
  expect(app.unsaved()).toBe(0);
  expect(await storedCurrency(app)).toBe('JPY');
  expect(screen.queryByText(NOT_SAVED)).toBeNull();
  expect((await storedLimit(app))?.limit_amount).toBe(75);
});

it('a currency change that lands ahead of a waiting limit never leaves it untold', async () => {
  const app = await openPlan(30000);
  // Storage fails for the limit and works for the next try of the same pass.
  app.refuseOnly(PETS);
  await typeLimit(app, '75');
  await screen.findByText(KEPT_LINE);
  await changeCurrency(app, 'JPY', '400');
  expect(await storedCurrency(app)).toBe('JPY');
  await app.mend();
  await app.settle();
  expect(app.unsaved()).toBe(0);
  await storedOrTold(app);
});

// A later currency change would take the place of this save in the queue, ahead of the limit.
it('no limit can be typed while a save of the Budget waits', async () => {
  const app = await openPlan(30000);
  app.refuse();
  await rename(app, 'Zed Plan two');
  await app.go('/plan/budgets/b-1/limits');
  await app.user.click(await screen.findByRole('button', { name: /Zed Pets/ }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Category limit' }));
  expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(app.unsaved()).toBe(1);
});
