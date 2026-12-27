import { saveKeys } from '@/db';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderApp } from './helpers/render-app';
import {
  chooseBackup,
  faultyApp,
  isClear,
  names,
  refuse,
  type User,
  WAITING,
} from './helpers/restore-clear-app';

/** Holds the writes the test picks, then turns them down; counts what was sent. */
function holdAndRefuse(app: ReturnType<typeof faultyApp>, picks: typeof isClear) {
  const held = { sent: 0, release: (): void => undefined };
  const wait = new Promise<void>((resolve) => (held.release = resolve));
  app.control.on = async (statements) => {
    if (!picks(statements)) return;
    held.sent += 1;
    await wait;
    refuse();
  };
  return held;
}

/** Focuses the button, presses it with Enter, and presses it again while it runs. */
async function pressTwiceByKeyboard(user: User, name: string, running: string) {
  const button = within(screen.getByRole('dialog')).getByRole('button', { name });
  button.focus();
  await user.keyboard('{Enter}');

  expect(await screen.findByRole('button', { name: running })).toBe(button);
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).not.toBeDisabled();
  expect(button).toHaveFocus();

  await user.click(button);
  await user.keyboard('{Enter}');
  return button;
}

describe('A refused Restore or a failed Clear keeps the keyboard focus (#688)', () => {
  it('leaves it on "Restore"', async () => {
    const user = userEvent.setup();
    const app = faultyApp();
    renderApp({ path: '/settings/data-backup', start: app.start });
    const dialog = await chooseBackup(user);
    // A change that stays unsaved: the Restore is refused.
    app.control.on = refuse;
    await app.db().tracker.write(saveKeys.preference('waiting'), WAITING);
    const held = holdAndRefuse(app, (statements) => names(statements, 'entry-waiting'));
    await user.type(within(dialog).getByLabelText(/Type RESTORE/i), 'RESTORE');

    const button = await pressTwiceByKeyboard(user, 'Restore', 'Restoring…');
    held.release();

    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(held.sent).toBe(1);
    expect(button).toHaveAccessibleName('Restore');
    expect(button).not.toHaveAttribute('aria-disabled');
    expect(button).toHaveFocus();
  });

  it('leaves it on "Clear This Device"', async () => {
    const user = userEvent.setup();
    const app = faultyApp();
    renderApp({ path: '/settings', start: app.start });
    await user.click(await screen.findByRole('button', { name: 'Clear This Device' }));
    await user.type(await screen.findByLabelText('Type CLEAR to confirm'), 'CLEAR');
    const held = holdAndRefuse(app, isClear);

    const button = await pressTwiceByKeyboard(user, 'Clear This Device', 'Clearing…');
    held.release();

    expect(await screen.findByText(/Couldn't clear this device/)).toBeInTheDocument();
    expect(held.sent).toBe(1);
    expect(button).toHaveAccessibleName('Clear This Device');
    expect(button).not.toHaveAttribute('aria-disabled');
    expect(button).toHaveFocus();
  });
});
