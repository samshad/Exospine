/** A switch made elsewhere, and the hold that lasts until the Budget is read again (#700). */
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { asShare, NOT_SAVED, openLimitsApp } from './helpers/limits-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const BUDGET_READ = 'FROM budgets WHERE id = ?';
const LOAD_FAILED = 'Could not load the budget.';

it('a limit that waits is not stored once another tab has switched to Percent', async () => {
  const app = await openLimitsApp();
  app.refuse();
  await app.setLimit('300');
  await app.meanwhile([
    { sql: "UPDATE budgets SET limit_mode = 'percentage', updated_at = updated_at + 1" },
  ]);
  await app.mend();
  await app.lookAgain();
  expect(await app.stands()).toEqual(asShare(null));
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
});

describe('after the switch has landed', () => {
  async function heldDialog() {
    const app = await openLimitsApp('fixed', 30000);
    app.refuse();
    await app.pressMode('Percent');
    const open = await app.openDialog();
    return { app, open };
  }

  it('Save stays off until the Budget is read again', async () => {
    const { app, open } = await heldDialog();
    app.slowReads(BUDGET_READ, 1500);
    await app.mend();
    expect(open.save()).toBeDisabled();
    await act(() => new Promise<void>((done) => setTimeout(done, 3500)));
    await waitFor(() => {
      expect(open.save()).toBeEnabled();
    });
  });

  it('the dialog says why Save is off, only while a read has failed', async () => {
    const { app, open } = await heldDialog();
    const why = () => open.dialog.queryByText(LOAD_FAILED);
    // While the switch waits, the kept line speaks, even when a read fails.
    app.failNext(1000, BUDGET_READ);
    await app.lookAgain();
    expect(why()).toBeNull();
    await app.mend();
    await app.lookAgain();
    expect((await open.dialog.findByText(LOAD_FAILED)).closest('[role="status"]')).not.toBeNull();
    expect(open.save()).toBeDisabled();
    // On its way again: nothing to say yet.
    app.readAgain();
    app.slowReads(BUDGET_READ, 1500);
    await app.lookAgain();
    expect(why()).toBeNull();
    expect(open.save()).toBeDisabled();
    await act(() => new Promise<void>((done) => setTimeout(done, 3500)));
    await waitFor(() => {
      expect(open.save()).toBeEnabled();
    });
    expect(why()).toBeNull();
  });

  it('a failed read keeps Save off; Cancel and Retry get the person out', async () => {
    const { app, open } = await heldDialog();
    app.failNext(1000, BUDGET_READ);
    await app.mend();
    await app.lookAgain();
    expect(open.save()).toBeDisabled();
    // The dialog has no Retry of its own: the page behind it does.
    expect(open.dialog.queryByRole('button', { name: 'Retry' })).toBeNull();
    await open.press('Cancel');
    expect(screen.queryByRole('dialog')).toBeNull();
    const retry = await screen.findByRole('button', { name: /Retry|Try again/ });
    expect(screen.getByRole('radio', { name: 'Amount' })).toBeChecked();
    app.readAgain();
    await app.user.click(retry);
    await app.settle();
    const again = await app.openDialog();
    await waitFor(() => {
      expect(again.save()).toBeEnabled();
    });
    expect(screen.getByRole('radio', { name: 'Percent', hidden: true })).toBeChecked();
  });
});
