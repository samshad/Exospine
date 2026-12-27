import { AnswerLostError, saveKeys } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { EntryId, MinorUnits } from '@/domain';
import { useSecondPressGuard } from '@/shared/hooks/use-second-press-guard';
import { renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { renderApp } from './helpers/render-app';
import {
  chooseBackup,
  confirmClear,
  faultyApp,
  isClear,
  isRestore,
  names,
  recordDownloads,
  refuse,
  typeAndRestore,
  type User,
  WAITING,
} from './helpers/restore-clear-app';

const PREFIX = "Couldn't restore backup: ";
const UNSAVED = `${PREFIX}some changes are not saved yet. Try again once they are saved. To restore without them, clear this device in Settings first, then restore.`;
const FAILED = `${PREFIX}it could not be saved. Nothing was changed. Try again.`;
const LOST = `${PREFIX}no answer came back, so it may have been saved. Reload Exospine and check before you try again.`;
const OTHER_TAB = 'Not saved: Exospine is now open in another tab.';
const CLEAR_FAILED = "Couldn't clear this device. Nothing was changed. Try again.";
const CLEAR_LOST =
  'No answer came back, so this device may have been cleared. Reload Exospine and check before you try again.';

/** An Entry that is stored, beside the one that waits. */
const KEPT = entrySeed([
  testEntry({ id: 'entry-kept' as EntryId, title: 'Kept Tea', amount: 100 as MinorUnits }),
]);

const pressRestore = (user: User) =>
  user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restore' }));

/** Makes a change that stays unsaved. */
async function leaveWaiting(app: ReturnType<typeof faultyApp>) {
  app.control.on = (s) => {
    if (names(s, 'entry-waiting')) refuse();
  };
  await app.db().tracker.write(saveKeys.preference('waiting'), WAITING);
}

const openData = () => {
  const app = faultyApp();
  const view = renderApp({ path: '/settings/data-backup', start: app.start });
  return { ...app, ...view };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Restore that does not save (#688)', () => {
  it.each([
    { name: 'failed', error: () => new Error('disk full'), text: FAILED },
    { name: 'answer lost', error: () => new AnswerLostError(new Error('gone')), text: LOST },
  ])('says so when $name, and a second press works', async ({ error, text }) => {
    const user = userEvent.setup();
    const app = openData();
    const dialog = await chooseBackup(user);
    app.control.on = (s) => {
      if (isRestore(s)) throw error();
    };
    await typeAndRestore(user, dialog);

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect((await screen.findAllByText(text)).length).toBe(2); // the line and the toast
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/retrying/i)).not.toBeInTheDocument();

    app.control.on = () => undefined;
    await typeAndRestore(user, await chooseBackup(user));
    expect((await screen.findAllByText('Backup restored')).length).toBeGreaterThan(0);
  });

  it('keeps the file and RESTORE when changes are unsaved, and one press restores later', async () => {
    const user = userEvent.setup();
    const downloads = recordDownloads();
    const app = faultyApp();
    const view = renderApp({ path: '/settings', start: app.start });
    await screen.findByRole('button', { name: 'Clear This Device' });
    // The tick shows only on a device that holds something, read as the page opens.
    await app.db().tracker.write(saveKeys.preference('kept'), KEPT);
    await view.router.navigate('/settings/data-backup');
    const dialog = await chooseBackup(user);
    await leaveWaiting(app);
    await typeAndRestore(user, dialog);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(UNSAVED);
    // One line only, so it is read out once, and no toast.
    expect(screen.getAllByText(UNSAVED)).toHaveLength(1);
    expect(within(dialog).getByLabelText(/Type RESTORE/i)).toHaveValue('RESTORE');
    expect(within(dialog).getByRole('checkbox', { name: /Safety Backup/ })).toBeChecked();
    expect(downloads).toHaveLength(0);

    app.control.on = () => undefined;
    await pressRestore(user);
    expect((await screen.findAllByText('Backup restored')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(await downloads[0]?.text()).toContain('Waiting Lunch');
  });

  it('keeps the line on the page after Cancel, and the next press works', async () => {
    const user = userEvent.setup();
    const downloads = recordDownloads();
    // jsdom stamps events with the date, a browser with the page's clock. Added before the guard.
    const stamp = (event: Event) => {
      Object.defineProperty(event, 'timeStamp', { value: performance.now() });
    };
    window.addEventListener('keydown', stamp, true);
    onTestFinished(() => {
      window.removeEventListener('keydown', stamp, true);
    });
    // The app puts this guard above every screen; `renderApp` does not.
    renderHook(() => {
      useSecondPressGuard();
    });
    const app = openData();
    const dialog = await chooseBackup(user);
    await leaveWaiting(app);
    await typeAndRestore(user, dialog);
    await within(dialog).findByRole('alert');

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    screen.getByRole('button', { name: 'Download Backup now' }).focus();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('alert')).toHaveTextContent(UNSAVED);
    await waitFor(() => {
      expect(downloads).toHaveLength(1);
    });
  });

  it('goes the way round: refused Restore, clear, first run, Restore', async () => {
    const user = userEvent.setup();
    recordDownloads();
    const app = openData();
    const dialog = await chooseBackup(user);
    await leaveWaiting(app);
    await typeAndRestore(user, dialog);
    await within(dialog).findByRole('alert');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await app.router.navigate('/settings');
    await confirmClear(user);
    await user.click(await screen.findByRole('button', { name: 'Get Started' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm' }));
    await screen.findByRole('heading', { name: 'Your Money Overview' });
    await app.router.navigate('/settings/data-backup');
    await typeAndRestore(user, await chooseBackup(user));

    expect((await screen.findAllByText('Backup restored')).length).toBeGreaterThan(0);
    expect(app.db().tracker.getState().unsavedCount).toBe(0);
  });

  it.each(['before the press', 'during the flush'])(
    'reads as another tab, with no download, when the tab stops %s',
    async (when) => {
      const user = userEvent.setup();
      const downloads = recordDownloads();
      const app = openData();
      const dialog = await chooseBackup(user);
      await leaveWaiting(app);
      let release: () => void = () => undefined;
      if (when === 'before the press') app.db().tracker.stop();
      else {
        const held = new Promise<void>((resolve) => (release = resolve));
        app.control.on = async (s) => {
          if (!names(s, 'entry-waiting')) return;
          await held;
          refuse();
        };
      }
      await typeAndRestore(user, dialog);
      app.db().tracker.stop();
      release();

      expect(await screen.findByRole('alert')).toHaveTextContent(PREFIX + OTHER_TAB);
      expect(downloads).toHaveLength(0);
    },
  );
});

describe('Clear This Device that does not save (#688)', () => {
  it.each([
    { name: 'failed', fail: refuse, text: CLEAR_FAILED },
    {
      name: 'answer lost',
      fail: () => {
        throw new AnswerLostError(new Error('gone'));
      },
      text: CLEAR_LOST,
    },
    { name: 'another tab', fail: null, text: OTHER_TAB },
  ])('says so when $name, and keeps the dialog', async ({ fail, text }) => {
    const user = userEvent.setup();
    const app = faultyApp();
    renderApp({ path: '/settings', start: app.start });
    await screen.findByRole('button', { name: 'Clear This Device' });
    if (fail === null) app.db().tracker.stop();
    else
      app.control.on = (s) => {
        if (isClear(s)) fail();
      };
    await confirmClear(user);

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByLabelText('Type CLEAR to confirm')).toHaveValue('CLEAR');
    expect(screen.queryByText(/retrying/i)).not.toBeInTheDocument();

    if (fail === null) return;
    app.control.on = () => undefined;
    await user.click(screen.getByRole('button', { name: 'Clear This Device' }));
    expect(await screen.findByRole('heading', { name: 'Welcome to Exospine' })).toBeInTheDocument();
  });

  it.each([
    { name: 'failed', fail: refuse, text: OTHER_TAB },
    {
      name: 'answer lost',
      fail: () => {
        throw new AnswerLostError(new Error('gone'));
      },
      text: CLEAR_LOST,
    },
  ])('reads right when the tab stops while it runs: $name', async ({ fail, text }) => {
    const user = userEvent.setup();
    const app = faultyApp();
    renderApp({ path: '/settings', start: app.start });
    await screen.findByRole('button', { name: 'Clear This Device' });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    app.control.on = async (s) => {
      if (!isClear(s)) return;
      await held;
      fail();
    };
    await confirmClear(user);
    await screen.findByRole('button', { name: 'Clearing…' });
    app.db().tracker.stop();
    release();

    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});
