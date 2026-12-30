/**
 * Story 31 of #33 ("type ERASE and be offered a Backup first"), plan §11 Texts "Download a Backup".
 */
import { entryStatement } from '@/db/__tests__/helpers/sync-data';
import { parseAndVerifyBackup } from '@/db/snapshot/restore-snapshot';
import type { MinorUnits } from '@/domain';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createWorld, type Device } from '../../db/__tests__/helpers/sync-devices';
import { fileNames } from '../../db/__tests__/helpers/sync-replace-rows';
import { recordFiles } from './helpers/record-files';
import * as danger from './helpers/sync-danger';
import { money } from './helpers/sync-outcomes';
import { SLOW } from './helpers/sync-screen';

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
  vi.restoreAllMocks();
});

const BACKUP = 'Download a Backup';
const FAILED = "Couldn't download backup. Nothing was downloaded.";
/** Rent $12.00 and, on top, $45.00. */
const HELD = { rent: 1200, net: 4500 };

async function opened() {
  const { b } = await danger.twoInStep(world);
  await b.save('entry:net', [entryStatement('net', 1000, { amount: 4500 as MinorUnits })]);
  await b.quiet();
  await world.settle();
  const files = recordFiles();
  const { user } = await danger.show(b, danger.SETTINGS);
  const box = await danger.openErase(user);
  const download = within(box.dialog).getByRole('button', { name: BACKUP });
  const cancel = within(box.dialog).getByRole('button', { name: 'Cancel' });
  await waitFor(() => {
    expect(box.field).toHaveFocus();
  }, SLOW);
  return { b, user, files, download, cancel, ...box };
}

/** The Entries of the one downloaded file, read with Restore's own checks: id to cents. */
async function amountsIn(files: ReturnType<typeof recordFiles>) {
  expect(files).toHaveLength(1);
  expect(files[0]?.name).toMatch(/^exospine-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const read = await parseAndVerifyBackup((await files[0]?.blob?.text()) ?? '');
  if (!read.ok) throw new Error(`Restore cannot read it: ${read.error.message}`);
  return Object.fromEntries(read.value.data.entries.map((row) => [row.id, row.amount]));
}

/** The file is not made until the returned function runs. */
function holdFile(b: Device) {
  const client = b.database.client;
  const query = client.query.bind(client);
  let release: () => void = () => undefined;
  const held = new Promise<void>((done) => (release = done));
  client.query = async (sql, params) => {
    if (sql.includes('FROM saved_titles')) await held;
    return query(sql, params);
  };
  return () => {
    release();
  };
}

const erased = () =>
  waitFor(() => {
    expect(fileNames(world.drive)).toEqual(['v1-epoch.json']);
  }, SLOW);

describe('§11 the Erase box offers "Download a Backup"', () => {
  it('gives one file with every Entry, erases nothing and keeps the box as it was', async () => {
    const { b, user, files, field, confirm, download, dialog } = await opened();
    await user.type(field, 'ERASE');
    const drive = danger.driveNow(world);
    const writes = () => b.net.sent.filter((one) => one.op !== 'list' && one.op !== 'download');
    const sent = writes().length;

    await user.click(download);

    await waitFor(() => {
      expect(files).toHaveLength(1);
    }, SLOW);
    expect(await amountsIn(files)).toEqual(HELD);
    await waitFor(() => {
      expect(confirm).toBeEnabled();
    }, SLOW);
    await b.quiet();
    expect(dialog).toBeInTheDocument();
    expect(field).toHaveValue('ERASE');
    expect(await money(b)).toEqual(HELD);
    expect(danger.driveNow(world)).toEqual(drive);
    expect(writes()).toHaveLength(sent);
    expect(b.status().job).toBeNull();
  });

  it('by keyboard: the box starts in the ERASE field, the button keeps the focus', async () => {
    const { user, files, field, download } = await opened();
    expect(field).toHaveFocus();
    for (let step = 0; step < 6 && document.activeElement !== download; step += 1) {
      await user.tab();
    }
    expect(download).toHaveFocus();

    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(files).toHaveLength(1);
    }, SLOW);
    await waitFor(() => {
      expect(download).toHaveTextContent(BACKUP);
    }, SLOW);
    expect(download).toHaveFocus();
  });

  it('while the file is made, both actions are off and Cancel works', async () => {
    const { b, user, files, field, confirm, download, cancel } = await opened();
    await user.type(field, 'ERASE');
    expect(confirm).toBeEnabled();
    const release = holdFile(b);
    download.focus();

    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(download).toHaveAttribute('aria-disabled', 'true');
    }, SLOW);
    expect(download).toHaveFocus();
    expect(confirm).toBeDisabled();
    await user.keyboard('{Enter}');
    expect(files).toHaveLength(0);
    expect(cancel).toBeEnabled();
    await user.click(cancel);
    await danger.noBox();
    release();
    await b.quiet();
    expect(files.length).toBeLessThanOrEqual(1);
    expect(await money(b)).toEqual(HELD);
    expect(b.status().job).toBeNull();
  });

  it.each(['list', 'remove'] as const)('is off while the erase runs (at %s)', async (op) => {
    const { b, user, files, field, confirm, download } = await opened();
    await user.type(field, 'ERASE');
    expect(download).toBeEnabled();
    const release = b.net.hold(op);
    const from = b.net.sent.length;

    await user.click(confirm);

    // Off either way: `disabled`, or `aria-disabled` so that the button keeps the focus.
    const off = ':disabled, [aria-disabled="true"]';
    await waitFor(() => {
      expect(confirm.matches(off)).toBe(true);
      expect(b.net.sent.slice(from).map((one) => one.op)).toContain(op);
    }, SLOW);
    expect(download).toBeInTheDocument();
    expect(download.matches(off)).toBe(true);
    await user.click(download);
    act(release);
    await erased();
    expect(files).toHaveLength(0);
  });

  it('works offline', async () => {
    const { b, user, files, download } = await opened();
    b.net.setOffline(true);
    b.login.goOffline();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(download).toBeEnabled();

    await user.click(download);

    await waitFor(() => {
      expect(files).toHaveLength(1);
    }, SLOW);
    expect(await amountsIn(files)).toEqual(HELD);
    expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
  });

  it.each(['erase', 'cancel'] as const)(
    'a failed download says so, and one can still %s',
    async (then) => {
      const { b, user, files, field, confirm, download, cancel, dialog } = await opened();
      await user.type(field, 'ERASE');
      const drive = danger.driveNow(world);
      const client = b.database.client;
      const query = client.query.bind(client);
      client.query = async (sql, params) => {
        if (sql.includes('FROM saved_titles')) throw new Error('disk read failed');
        return query(sql, params);
      };

      await user.click(download);

      expect(await screen.findByText(FAILED, {}, SLOW)).toBeVisible();
      expect(files).toHaveLength(0);
      expect(dialog).toBeInTheDocument();
      expect(field).toHaveValue('ERASE');
      expect(await money(b)).toEqual(HELD);
      expect(danger.driveNow(world)).toEqual(drive);
      await waitFor(() => {
        expect(confirm).toBeEnabled();
      }, SLOW);

      if (then === 'erase') {
        await user.click(confirm);
        await erased();
        return;
      }
      await user.click(cancel);
      await danger.noBox();
      expect(await money(b)).toEqual(HELD);
      expect(danger.driveNow(world)).toEqual(drive);
    },
  );

  it.each(['signed in', 'signed out'])('%s: not there while an Erase is unfinished', async (at) => {
    const { b } = await danger.unfinishedErase(world);
    if (at === 'signed out') await act(() => b.database.session.signOut());
    const { user } = await danger.show(b, danger.SETTINGS);

    await user.click(await screen.findByRole('button', { name: danger.ERASE }, SLOW));
    const dialog = await screen.findByRole('dialog', { name: danger.ERASE }, SLOW);

    expect(within(dialog).getByText(/Erase All Data is not finished/)).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: /Backup/ })).not.toBeInTheDocument();
  });
});
