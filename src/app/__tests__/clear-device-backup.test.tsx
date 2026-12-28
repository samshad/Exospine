import { saveKeys } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { EntryId, MinorUnits } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderApp } from './helpers/render-app';
import { faultyApp, isClear, type User } from './helpers/restore-clear-app';

const DOWNLOAD = 'Download Backup now';
const CLEAR = 'Clear This Device';
const FIELD = 'Type CLEAR to confirm';
const FILE_NAME = 'exospine-backup-2026-12-14.json';

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-14T12:00:00Z'));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Every file the app hands to the browser, by name and content. */
function recordFiles() {
  const blobs: Blob[] = [];
  const files: { name: string; blob: Blob | undefined }[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    blobs.push(blob as Blob);
    return 'blob:mock-url';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    files.push({ name: this.download, blob: blobs.at(-1) });
  });
  return files;
}

/** Settings over one saved Entry; counts the writes of a clear. */
async function openSettings() {
  const user = userEvent.setup();
  const files = recordFiles();
  const app = faultyApp();
  const clears = { sent: 0 };
  app.control.on = (statements) => {
    if (isClear(statements)) clears.sent += 1;
  };
  renderApp({ path: '/settings', start: app.start });
  await screen.findByRole('button', { name: CLEAR });
  const lunch = testEntry({
    id: 'e-kept' as EntryId,
    title: 'Kept Lunch',
    amount: 900 as MinorUnits,
  });
  await app.db().tracker.write(saveKeys.preference('seed'), entrySeed([lunch]));
  const titles = () => app.db().client.query('SELECT title FROM entries');
  return { ...app, user, files, clears, titles };
}

async function openDialog(user: User) {
  await user.click(await screen.findByRole('button', { name: CLEAR }));
  const dialog = within(await screen.findByRole('dialog'));
  return {
    download: () => dialog.getByRole('button', { name: /Download Backup now|Creating Backup/ }),
    clear: () => dialog.getByRole('button', { name: CLEAR }),
    field: () => dialog.getByLabelText(FIELD),
    cancel: () => dialog.getByRole('button', { name: 'Cancel' }),
  };
}

describe('Clear This Device offers a Backup (#700)', () => {
  it('makes the Backup file, keeps the dialog and the typed word, and clears nothing', async () => {
    const app = await openSettings();
    const dialog = await openDialog(app.user);
    await app.user.type(dialog.field(), 'CLEAR');

    await app.user.click(dialog.download());

    await waitFor(() => {
      expect(app.files).toHaveLength(1);
    });
    expect(app.files[0]?.name).toBe(FILE_NAME);
    const backup = JSON.parse((await app.files[0]?.blob?.text()) ?? '') as {
      formatVersion: number;
      data: { entries: { title: string }[] };
    };
    expect(backup.formatVersion).toBe(1);
    expect(backup.data.entries.map((entry) => entry.title)).toEqual(['Kept Lunch']);
    await waitFor(() => {
      expect(dialog.clear()).toBeEnabled();
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(dialog.field()).toHaveValue('CLEAR');
    expect(app.clears.sent).toBe(0);
    expect(await app.titles()).toEqual([{ title: 'Kept Lunch' }]);
  });

  it('holds both buttons while the Backup is made, and keeps the keyboard on the pressed one', async () => {
    const app = await openSettings();
    const dialog = await openDialog(app.user);
    await app.user.type(dialog.field(), 'CLEAR');
    expect(dialog.clear()).toBeEnabled();
    const client = app.db().client;
    const query = client.query.bind(client);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    client.query = async (sql, params) => {
      if (sql.includes('FROM saved_titles')) await held;
      return query(sql, params);
    };
    const button = dialog.download();
    button.focus();

    await app.user.keyboard('{Enter}');

    expect(await screen.findByRole('button', { name: 'Creating Backup…' })).toBe(button);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    expect(dialog.clear()).toBeDisabled();
    await app.user.keyboard('{Enter}');
    expect(app.files).toHaveLength(0);

    release();

    await waitFor(() => {
      expect(button).toHaveTextContent(DOWNLOAD);
    });
    expect(app.files).toHaveLength(1);
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    expect(dialog.clear()).toBeEnabled();
    expect(app.clears.sent).toBe(0);
    expect(await app.titles()).toEqual([{ title: 'Kept Lunch' }]);
  });

  it('says a failed Backup, stays, clears nothing, and works on a second press', async () => {
    const app = await openSettings();
    const dialog = await openDialog(app.user);
    await app.user.type(dialog.field(), 'CLEAR');
    const client = app.db().client;
    const query = client.query.bind(client);
    let fail = true;
    client.query = async (sql, params) => {
      if (fail && sql.includes('FROM saved_titles')) throw new Error('disk read failed');
      return query(sql, params);
    };

    await app.user.click(dialog.download());

    expect(
      await screen.findByText("Couldn't download backup. Nothing was downloaded."),
    ).toBeInTheDocument();
    expect(app.files).toHaveLength(0);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(dialog.field()).toHaveValue('CLEAR');
    expect(app.clears.sent).toBe(0);
    expect(await app.titles()).toEqual([{ title: 'Kept Lunch' }]);

    fail = false;
    await waitFor(() => {
      expect(dialog.download()).toBeEnabled();
    });
    await app.user.click(dialog.download());
    await waitFor(() => {
      expect(app.files.map((file) => file.name)).toEqual([FILE_NAME]);
    });
  });

  it('starts in an empty CLEAR field each time, and clears without a download', async () => {
    const app = await openSettings();
    const first = await openDialog(app.user);
    await waitFor(() => {
      expect(first.field()).toHaveFocus();
    });
    await app.user.keyboard('CLEAR');
    await app.user.click(first.cancel());
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await app.titles()).toEqual([{ title: 'Kept Lunch' }]);

    const again = await openDialog(app.user);
    expect(again.field()).toHaveValue('');
    await waitFor(() => {
      expect(again.field()).toHaveFocus();
    });
    expect(again.clear()).toBeDisabled();
    await app.user.keyboard('CLEAR');
    await app.user.click(again.clear());

    expect(
      await screen.findByRole('heading', { name: /Welcome to Exospine/i }),
    ).toBeInTheDocument();
    expect(app.clears.sent).toBe(1);
    expect(app.files).toHaveLength(0);
  });
});
