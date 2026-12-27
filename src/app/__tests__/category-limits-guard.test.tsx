/** A limit is stored only in the mode and currency it was typed in (#700). */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { asAmount, asShare, NOT_SAVED, openLimitsApp } from './helpers/limits-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const euros = { sql: "UPDATE budgets SET currency = 'EUR', updated_at = updated_at + 1" };

describe.each([
  ['fixed', 'Percent', '300', asShare(null)],
  ['percentage', 'Amount', '30', asAmount(null)],
] as const)('row 3, from %s: %s waits, then a limit', (mode, other, text, expected) => {
  it('is not saved in the old mode', async () => {
    const app = await openLimitsApp(mode);
    app.refuse();
    await app.pressMode(other);
    await app.setLimit(text);
    await app.mend();
    await app.lookAgain();
    expect(await app.stands()).toEqual(expected);
  });
});

it('row 4: the currency waits, then a limit under "Limit (CAD)" is not saved', async () => {
  const app = await openLimitsApp();
  app.refuse();
  await app.write('currency', euros);
  await app.setLimit('30');
  await app.mend();
  await app.lookAgain();
  expect(await app.stands()).toEqual(asAmount(null, 'EUR'));
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
});

describe('row 5: the Undo of a removed limit', () => {
  it('writes nothing once the Budget is in percent', async () => {
    const app = await openLimitsApp('fixed', 30000);
    const undo = await app.removeLimit();
    await app.pressMode('Percent');
    await app.user.click(undo);
    await app.settle();
    expect(await app.stands()).toEqual(asShare(null));
    expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  });

  it('writes nothing once the Budget has another currency', async () => {
    const app = await openLimitsApp('fixed', 30000);
    const undo = await app.removeLimit();
    await app.write('currency', euros);
    await app.lookAgain();
    await app.user.click(undo);
    await app.settle();
    expect(await app.stands()).toEqual(asAmount(null, 'EUR'));
    expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  });

  it('keeps a share set since, and does not look done', async () => {
    const app = await openLimitsApp('fixed', 30000);
    const undo = await app.removeLimit();
    await app.pressMode('Percent');
    await app.setLimit('20');
    await app.user.click(undo);
    await app.settle();
    expect(await app.stands()).toEqual(asShare(2000));
    expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  });
});

it('the dialog: Percent waits, 300 is typed, Percent lands: it is never saved as 300%', async () => {
  const app = await openLimitsApp();
  app.refuse();
  await app.pressMode('Percent');
  const open = await app.openDialog();
  await open.type('300');
  await app.mend();
  await app.lookAgain();
  await open.press('Save');
  expect(await app.stands()).toEqual(asShare(null));
});
