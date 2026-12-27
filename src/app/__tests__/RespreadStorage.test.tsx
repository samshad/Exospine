import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installmentLoanSeed, makeUneven } from './helpers/installment-seed';
import { KEPT_LINE } from './helpers/kept-app';
import { openCounted } from './helpers/press-once';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

async function openLoan() {
  const app = await openCounted('/plan/loans/l1', [...installmentLoanSeed(), makeUneven()]);
  const button = await app.press('Respread');
  await app.settle();
  return {
    ...app,
    button,
    pressIt: async () => {
      await app.user.click(button);
      await app.settle();
    },
    /** The set was written `times` times, and one set is left. */
    expectSets: async (times: number) => {
      expect(await app.stored('INSERT')).toBe(4 * times);
      expect(await app.waiting()).toBe(4);
    },
  };
}

// More rows: `loan-forgive-respread-kept.test.tsx`; a fast double press: `PressOnce.test.tsx`.
describe('Respread', () => {
  it('that storage refuses, pressed once, writes one set when storage recovers', async () => {
    const app = await openLoan();
    app.refuse();
    await app.pressIt();
    expect(await screen.findByText(KEPT_LINE)).toBeVisible();
    await app.expectSets(0);
    await app.mend();
    await app.expectSets(1);
    expect(screen.queryByText(KEPT_LINE)).toBeNull();
    expect(app.button).toBeEnabled();
  });

  it.each([
    ['once', 1],
    ['again while it is on its way', 2],
  ])('on slow storage, pressed %s, writes one set', async (_, presses) => {
    const app = await openLoan();
    const land = app.hold();
    await app.pressIt();
    expect(app.button).toBeDisabled();
    if (presses === 2) await app.pressIt();
    await app.expectSets(0);
    land();
    await app.settle();
    await app.expectSets(1);
  });

  it.each([
    ['once', 1],
    ['again on the same page', 2],
  ])('saved with its answer lost, pressed %s, writes one set', async (_, presses) => {
    const app = await openLoan();
    app.loseAnswer();
    await app.pressIt();
    expect(screen.getByText(KEPT_LINE)).toBeVisible();
    expect(app.button).toBeDisabled();
    if (presses === 2) await app.pressIt();
    await app.retry();
    await app.expectSets(1);
  });
});
