/** Where first run ends after "Clear this Device" (#700). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

type App = Awaited<ReturnType<typeof openKeptApp>>;

async function confirmClear({ user }: App) {
  await user.click(await screen.findByRole('button', { name: 'Clear This Device' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Clear this device?' }));
  await user.type(dialog.getByRole('textbox'), 'CLEAR');
  await user.click(dialog.getByRole('button', { name: 'Clear This Device' }));
}

it('first run after a clear ends on Overview', async () => {
  const app = await openKeptApp('/settings', []);
  const { user, settle } = app;
  await confirmClear(app);
  const start = await screen.findByRole('button', { name: 'Get Started' });
  // The press guard of the clear ends first.
  await vi.advanceTimersByTimeAsync(2000);
  // The focus is not lost: the next Tab reaches the welcome page's button.
  await user.tab();
  expect(start).toHaveFocus();
  await user.keyboard('{Enter}');
  await user.click(await screen.findByRole('radio', { name: /CAD/ }));
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
  await settle();
  expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(
    'Your Money Overview',
  );
});

it('a refused clear stays on Settings with its message', async () => {
  const app = await openKeptApp('/settings', []);
  // Only once the app is open: a refused write before that would stop its start.
  await screen.findByRole('button', { name: 'Clear This Device' });
  app.refuse();
  await confirmClear(app);
  await app.settle();
  expect(
    screen.getByText("Couldn't clear this device. Nothing was changed. Try again."),
  ).toBeInTheDocument();
  expect(screen.getByRole('dialog', { name: 'Clear this device?' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1, hidden: true })).toHaveTextContent('Settings');
});
