import { accountStatement, testAccount } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, GoalId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectKept, KEPT_LINE, openKeptApp } from './helpers/kept-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

type App = Awaited<ReturnType<typeof openKeptApp>>;
let opened: App | undefined;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  // What still waits is given up, so that no Goal stays held for the next test.
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const NAME = 'Recurring contribution';
const AMOUNT = 'Amount per contribution';

const openDialog = () => within(screen.getByRole('dialog', { name: NAME }));
const saveButton = () => openDialog().getByRole('button', { name: 'Save' });

async function expectClosed() {
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

/** Opens the dialog and fills in a contribution of `amount` to Savings. */
async function fill(app: App, amount: string) {
  await app.user.click(await screen.findByRole('button', { name: NAME }));
  const dialog = within(await screen.findByRole('dialog', { name: NAME }));
  await app.user.click(await dialog.findByRole('combobox', { name: 'To' }));
  await app.user.click(await screen.findByRole('option', { name: /Savings/ }));
  await app.user.type(dialog.getByLabelText(AMOUNT), amount);
  return dialog;
}

async function cancel(app: App) {
  await app.user.click(openDialog().getByRole('button', { name: 'Cancel' }));
  await expectClosed();
}

/** Leaves the Goal page of Trip and opens it again. */
async function leaveAndReturn(app: App) {
  for (const id of ['g2', 'g1']) {
    await app.go(`/plan/goals/${id}`);
    await app.settle();
  }
}

/** The amounts stored for a Goal, smallest first. */
async function amounts(app: App, goalId: 'g1' | 'g2') {
  const rows = await app.query<{ amount: number }>(
    `SELECT amount FROM entries WHERE goal_id = '${goalId}' ORDER BY amount`,
  );
  return rows.map((row) => row.amount);
}

/** One series: today's Transfer and the next one, two halves each. */
const series = (amount: number) => [amount, amount, amount, amount];

/** The Goal page of Trip, with storage that works. */
async function openTrip() {
  const app = await openKeptApp('/plan/goals/g1', [
    accountStatement(testAccount({ id: 'sav' as AccountId, name: 'Savings', sortOrder: 6 })),
    goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })),
    goalStatement(testGoal({ id: 'g2' as GoalId, name: 'Car' })),
  ]);
  opened = app;
  // Both read before, so that going from one to the other shows no loading page between them.
  await app.settle();
  await leaveAndReturn(app);
  return app;
}

/** The Goal page of Trip, with a Recurring contribution of 100.00 that storage refused. */
async function openKept() {
  const app = await openTrip();
  const dialog = await fill(app, '100');
  app.refuse();
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await expectKept(NAME, 'Save');
  return { app, dialog };
}

it('a kept Recurring contribution keeps Save off, is written once and closes when it is saved', async () => {
  const { app, dialog } = await openKept();
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.mend();
  expect(screen.queryByRole('dialog')).toBeNull();
  // Today's Transfer and the next one, two halves each.
  expect(await app.query("SELECT id FROM entries WHERE goal_id = 'g1'")).toHaveLength(4);
});

it('a kept Recurring contribution of one Goal is not on the page of another Goal', async () => {
  const { app } = await openKept();
  await app.go('/plan/goals/g2');
  await app.settle();
  expect(screen.queryByRole('dialog')).toBeNull();
  await app.user.click(screen.getByRole('button', { name: NAME }));
  await app.mend();
  // The late save of the first Goal closes only its own dialog.
  const dialog = within(screen.getByRole('dialog', { name: NAME }));
  expect(dialog.getByLabelText('Amount per contribution')).toHaveValue('');
  expect(await app.query("SELECT id FROM entries WHERE goal_id = 'g1'")).toHaveLength(4);
  expect(await app.query("SELECT id FROM entries WHERE goal_id = 'g2'")).toEqual([]);
});

describe('A second Recurring contribution while the first still waits', () => {
  it('waits in a dialog opened later, and then both are stored', async () => {
    const { app } = await openKept();
    await cancel(app);
    await fill(app, '40');
    await expectKept(NAME, 'Save');
    await app.user.type(openDialog().getByLabelText(AMOUNT), '{Enter}');
    await app.mend();
    expect(await amounts(app, 'g1')).toEqual(series(10000));
    // The late save leaves this dialog open, with what was typed in it.
    expect(openDialog().getByLabelText(AMOUNT)).toHaveValue('40');
    expect(openDialog().queryByText(KEPT_LINE)).toBeNull();
    await app.user.click(saveButton());
    await expectClosed();
    expect(await amounts(app, 'g1')).toEqual([...series(4000), ...series(10000)]);
  });

  it('waits after the page was left and opened again', async () => {
    const { app } = await openKept();
    await leaveAndReturn(app);
    await fill(app, '40');
    await expectKept(NAME, 'Save');
    await app.mend();
    expect(saveButton()).toBeEnabled();
    expect(await amounts(app, 'g1')).toEqual(series(10000));
  });

  it('waits while slow storage has not answered, without the line', async () => {
    const app = await openTrip();
    await fill(app, '100');
    const land = app.hold();
    await app.user.click(saveButton());
    await leaveAndReturn(app);
    await fill(app, '40');
    expect(saveButton()).toBeDisabled();
    expect(openDialog().queryByText(KEPT_LINE)).toBeNull();
    land();
    await app.settle();
    expect(saveButton()).toBeEnabled();
    expect(await amounts(app, 'g1')).toEqual(series(10000));
  });

  it('can be entered once the first was given up', async () => {
    const { app } = await openKept();
    await cancel(app);
    await fill(app, '40');
    await expectKept(NAME, 'Save');
    app.stop();
    await waitFor(() => {
      expect(saveButton()).toBeEnabled();
    });
    expect(await amounts(app, 'g1')).toEqual([]);
  });

  it('is not blocked for another Goal', async () => {
    const { app } = await openKept();
    await app.go('/plan/goals/g2');
    await app.settle();
    await fill(app, '40');
    expect(saveButton()).toBeEnabled();
    await app.user.click(saveButton());
    await app.mend();
    expect(await amounts(app, 'g1')).toEqual(series(10000));
    expect(await amounts(app, 'g2')).toEqual(series(4000));
  });
});

it('a single press on slow storage is stored once and closes the dialog', async () => {
  const app = await openTrip();
  await fill(app, '100');
  const land = app.hold();
  await app.user.click(saveButton());
  expect(saveButton()).toBeDisabled();
  land();
  await expectClosed();
  expect(await amounts(app, 'g1')).toEqual(series(10000));
});

it('a Recurring contribution whose save cannot start leaves Save on', async () => {
  const app = await openTrip();
  await fill(app, '100');
  app.failNext(1, 'FROM goals');
  await app.user.click(saveButton());
  expect(
    await screen.findByText("Couldn't save the recurring contribution. Nothing was changed."),
  ).toBeVisible();
  expect(saveButton()).toBeEnabled();
  expect(await amounts(app, 'g1')).toEqual([]);
  await app.user.click(saveButton());
  await expectClosed();
  expect(await amounts(app, 'g1')).toEqual(series(10000));
});

// Known limit: its retry never settles, so its own Goal stays held until the app is loaded again.
it('a Recurring contribution stored with its answer lost keeps its Goal waiting', async () => {
  const app = await openTrip();
  await fill(app, '100');
  app.loseAnswer();
  await app.user.click(saveButton());
  await expectKept(NAME, 'Save');
  await app.retry();
  expect(app.unsaved()).toBe(1);
  await cancel(app);
  await fill(app, '40');
  await expectKept(NAME, 'Save');
  expect(await amounts(app, 'g1')).toEqual(series(10000));
});
