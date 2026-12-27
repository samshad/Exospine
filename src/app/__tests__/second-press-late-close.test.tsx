/** A dialog whose write waited closes by itself once it is saved: a press right then does nothing. */
import { accountStatement, testAccount } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, GoalId } from '@/domain';
import { SECOND_PRESS_MS } from '@/shared/lib/second-press';
import { pressAt } from '@/test/press-at';
import { createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openLoan } from './helpers/forgive-respread-app';
import { installmentLoanSeed } from './helpers/installment-seed';
import { expectKept, KEPT_LINE, openKeptApp } from './helpers/kept-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

// The page's clock stands still, so a slow machine does not use up the short while of the guard.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'performance'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

type App = Awaited<ReturnType<typeof openKeptApp>>;
const FORGIVE = 'Forgive remaining';
const RECURRING = 'Recurring contribution';
const button = (name: string) => screen.getByRole('button', { name });
/** What the page behind the dialog still shows after the save. */
const behindIt = (name: string) => screen.getByRole(name === 'Edit' ? 'link' : 'button', { name });
const inDialog = (name: string) => within(screen.getByRole('dialog', { name }));
const SAVE_AT = [100, 100] as const;
/** Where Cancel was, well away from the saving press. */
const CANCEL_AT = [20, 100] as const;

/** Presses the saving button while storage refuses, so that the dialog stays open and waits. */
async function saveKept(app: App, dialog: string, save: string) {
  app.refuse();
  pressAt(inDialog(dialog).getByRole('button', { name: save }), ...SAVE_AT);
  await app.settle();
  await expectKept(dialog, save);
}

async function forgiveKept(): Promise<App> {
  const app = await openLoan(FORGIVE);
  await saveKept(app, FORGIVE, FORGIVE);
  return app;
}

async function paymentKept(): Promise<App> {
  const app = await openKeptApp('/plan/loans/l1', installmentLoanSeed());
  await app.user.click(await screen.findByRole('button', { name: 'Record Payment' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Pay loan' }));
  const amount = await dialog.findByLabelText('Amount');
  await app.user.clear(amount);
  await app.user.type(amount, '250');
  await saveKept(app, 'Pay loan', 'Pay');
  return app;
}

async function recurringKept(): Promise<App> {
  const app = await openKeptApp('/plan/goals/g1', [
    accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings', sortOrder: 6 })),
    goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })),
  ]);
  await app.user.click(await screen.findByRole('button', { name: RECURRING }));
  const dialog = within(await screen.findByRole('dialog', { name: RECURRING }));
  await app.user.click(await dialog.findByRole('combobox', { name: 'To' }));
  await app.user.click(await screen.findByRole('option', { name: /Savings/ }));
  await app.user.type(dialog.getByLabelText('Amount per contribution'), '100');
  await saveKept(app, RECURRING, 'Save');
  return app;
}

/** Whether a press at a place reaches the control `name` of the page. */
function reaches(name: string, [x, y]: readonly [number, number]): boolean {
  const pressed = vi.fn();
  const target = behindIt(name);
  target.addEventListener('click', pressed, { once: true });
  pressAt(target, x, y);
  target.removeEventListener('click', pressed);
  return pressed.mock.calls.length > 0;
}

/** Whether a new Enter reaches the control `name` of the page. */
function enterReaches(name: string): boolean {
  const target = behindIt(name);
  const event = createEvent.keyDown(target, { key: 'Enter' });
  // jsdom stamps events with the date, a browser with the page's clock.
  Object.defineProperty(event, 'timeStamp', { value: performance.now() });
  const through = fireEvent(target, event);
  fireEvent.keyUp(target, { key: 'Enter' });
  return through;
}

describe.each([
  { what: 'Forgive', open: forgiveKept, behind: 'Archive' },
  { what: 'Record payment', open: paymentKept, behind: 'Record Payment' },
  { what: 'the recurring contribution', open: recurringKept, behind: 'Edit' },
])('the dialog of $what that closes by itself once it is saved', ({ open, behind }) => {
  it.each([
    { where: 'on the saving spot', at: SAVE_AT },
    { where: 'where Cancel was', at: CANCEL_AT },
  ])('lets no press through $where, until a short while later', async ({ at }) => {
    const app = await open();
    await app.mend();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(reaches(behind, at)).toBe(false);
    vi.advanceTimersByTime(SECOND_PRESS_MS);
    expect(reaches(behind, at)).toBe(true);
  });

  it('lets no Enter through, until a short while later', async () => {
    const app = await open();
    await app.mend();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(enterReaches(behind)).toBe(false);
    vi.advanceTimersByTime(SECOND_PRESS_MS);
    expect(enterReaches(behind)).toBe(true);
  });
});

describe('a late save that closes no dialog leaves every press alone', () => {
  it('after a Respread', async () => {
    const app = await openLoan('Respread');
    app.refuse();
    pressAt(button('Respread'), ...SAVE_AT);
    await app.settle();
    expect(await screen.findByText(KEPT_LINE)).toBeVisible();
    await app.mend();
    expect(app.unsaved()).toBe(0);
    expect(enterReaches('Archive')).toBe(true);
    expect(reaches('Archive', SAVE_AT)).toBe(true);
  });

  it('after a Forgive whose dialog the person closed meanwhile', async () => {
    const app = await forgiveKept();
    pressAt(inDialog(FORGIVE).getByRole('button', { name: 'Cancel' }), ...CANCEL_AT);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await app.mend();
    expect(app.unsaved()).toBe(0);
    expect(enterReaches('Archive')).toBe(true);
    expect(reaches('Archive', CANCEL_AT)).toBe(true);
  });
});
