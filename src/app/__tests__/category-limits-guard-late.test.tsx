/** An old Undo that waits, then the switch back to the mode it was typed in (#700). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { asAmount, NOT_SAVED, openLimitsApp } from './helpers/limits-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const currency = (code: string) => ({
  sql: 'UPDATE budgets SET currency = ?, updated_at = updated_at + 1',
  params: [code],
});

describe.each([
  ['failing until both are pressed', false],
  ['working again before Amount is pressed', true],
])('300 removed, Percent, the old Undo waits, then Amount; storage %s', (_name, early) => {
  it.each([
    ['nothing', null, asAmount(null)],
    ['20% set meanwhile', '20', asAmount(20000)],
  ] as const)('with %s stored: the Undo is refused and told', async (_stored, since, expected) => {
    const app = await openLimitsApp('fixed', 30000);
    const undo = await app.removeLimit();
    await app.pressMode('Percent');
    if (since !== null) await app.setLimit(since);
    app.refuse();
    await app.user.click(undo);
    await app.settle();
    // Told at the press: nothing of the Undo waits.
    expect(await screen.findByText(NOT_SAVED)).toBeVisible();
    expect(app.unsaved()).toBe(0);
    if (early) app.work();
    await app.pressMode('Amount');
    await app.mend();
    await app.lookAgain();
    expect(await app.stands()).toEqual(expected);
  });
});

it('a change back of the currency that waits at the press does not let it through', async () => {
  const app = await openLimitsApp('fixed', 30000);
  const undo = await app.removeLimit();
  await app.write('currency', currency('EUR'));
  app.refuse();
  await app.write('currency', currency('CAD'));
  await app.user.click(undo);
  await app.settle();
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  await app.mend();
  await app.lookAgain();
  expect(await app.stands()).toEqual(asAmount(null));
});

it('a limit typed in the stored mode waits as before, behind a new amount', async () => {
  const app = await openLimitsApp();
  app.refuse();
  await app.write('amount', { sql: 'UPDATE budgets SET amount = 200000' });
  await app.setLimit('300');
  await app.mend();
  await app.lookAgain();
  expect(await app.stands()).toEqual(asAmount(30000));
  expect(screen.queryByText(NOT_SAVED)).toBeNull();
});

it('a Budget that cannot be read at the press is no reason to refuse', async () => {
  const app = await openLimitsApp('fixed', 30000);
  const undo = await app.removeLimit();
  app.failNext(1, 'FROM budgets WHERE id = ?');
  await app.user.click(undo);
  await app.settle();
  expect(await app.stands()).toEqual(asAmount(30000));
  expect(screen.queryByText(NOT_SAVED)).toBeNull();
});
