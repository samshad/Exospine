/** The mode switch goes after every limit pressed before it; what waits beside it (#700). */
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import { asShare, NOT_SAVED, openLimitsApp, PETS } from './helpers/limits-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const euros = { sql: "UPDATE budgets SET currency = 'EUR', updated_at = updated_at + 1" };
const doubled = { sql: 'UPDATE budgets SET amount = 200000, updated_at = updated_at + 1' };

describe('a switch behind a waiting change', () => {
  it.each([
    ['at the press', true],
    ['on the next try', false],
  ])('never overtakes the limit, storage working again %s', async (_name, atPress) => {
    const app = await openLimitsApp();
    app.refuse();
    await app.setLimit('300');
    if (atPress) app.work();
    await app.pressMode('Percent');
    await app.mend();
    await app.lookAgain();
    expect(await app.stands()).toEqual(asShare(3000));
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });

  it('converts with the amount that waited', async () => {
    const app = await openLimitsApp('fixed', 30000);
    app.refuse();
    await app.write('amount', doubled);
    app.work();
    await app.pressMode('Percent');
    await app.mend();
    await app.lookAgain();
    expect(await app.stands()).toEqual(asShare(1500));
  });

  it('refuses and tells a limit typed in the currency that waits before it', async () => {
    const app = await openLimitsApp();
    app.refuse();
    await app.write('currency', euros);
    await app.setLimit('30');
    await app.pressMode('Percent');
    await app.mend();
    await app.lookAgain();
    expect(await app.stands()).toEqual(asShare(null, 'EUR'));
    expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  });

  it('pressed twice stores one switch', async () => {
    const app = await openLimitsApp('fixed', 30000);
    app.refuse();
    await app.pressMode('Percent');
    await app.pressMode('Percent');
    await app.mend();
    await app.lookAgain();
    expect(await app.stands()).toEqual(asShare(3000));
    expect(app.unsaved()).toBe(0);
  });
});

describe('beside a waiting switch', () => {
  it('a deleted Category takes its limit, and the switch still lands', async () => {
    const app = await openLimitsApp('fixed', 30000);
    app.refuse();
    await app.pressMode('Percent');
    await app.meanwhile([
      { sql: 'DELETE FROM budget_category_limits WHERE category_id = ?', params: [PETS] },
      { sql: 'DELETE FROM categories WHERE id = ?', params: [PETS] },
    ]);
    await app.mend();
    await app.lookAgain();
    expect(await app.stands()).toEqual(asShare(null));
    expect(app.unsaved()).toBe(0);
  });

  it('the Undo of a removed limit lands first and is converted with it', async () => {
    const app = await openLimitsApp('fixed', 30000);
    const undo = await app.removeLimit();
    app.refuse();
    await app.pressMode('Percent');
    app.work();
    await app.user.click(undo);
    await app.settle();
    await app.mend();
    await app.lookAgain();
    expect(await app.stands()).toEqual(asShare(3000));
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });
});

it.each(['Save', 'Remove limit'])('while a switch waits, %s is off and says why', async (name) => {
  const app = await openLimitsApp('fixed', 30000);
  app.refuse();
  await app.pressMode('Percent');
  const open = await app.openDialog();
  expect(open.dialog.getByRole('button', { name })).toBeDisabled();
  expect(await open.dialog.findByText(KEPT_LINE)).toBeVisible();
  // `heldRows` outlives the app of one test: let the switch settle.
  await app.mend();
});

it('the switch holds its Budget after the page was left, until it has landed', async () => {
  const app = await openLimitsApp('fixed', 30000);
  app.refuse();
  await app.pressMode('Percent');
  await app.go('/accounts');
  await app.go('/plan/budgets/b-1/limits');
  await screen.findByRole('button', { name: /Zed Pets/ });
  const open = await app.openDialog();
  expect(open.save()).toBeDisabled();
  await app.mend();
  await app.settle();
  await waitFor(() => {
    expect(open.save()).toBeEnabled();
  });
  expect(await app.stands()).toEqual(asShare(3000));
});
