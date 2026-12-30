/** Plan §9 and §11 (QB2): the notices together, "Download Safety Backup" and "Dismiss". */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { removedFileName } from '@/domain/sync/drive-files';
import { orderNotices } from '@/domain/sync/notices';
import type { SyncNotice } from '@/domain/sync/status';

import { dataOf } from '../../db/__tests__/helpers/sync-data';
import { createWorld } from '../../db/__tests__/helpers/sync-devices';
import { tieId } from '../../db/__tests__/helpers/sync-replace-rows';
import { syncSection, toasts } from './helpers/sign-in-screen';
import * as state from './helpers/sync-notice-states';
import { DATA, noticeLine, openApp, SLOW, syncProblemLinks, must } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
  vi.restoreAllMocks();
});

/** Plan §9 `SyncNotice`, in the order listed there, with the first text of each on screen. */
const LISTED: readonly { notice: SyncNotice; text: RegExp }[] = [
  { notice: { kind: 'erased' }, text: /data was erased on another device/ },
  { notice: { kind: 'removed' }, text: /This device was removed from Sync/ },
  {
    notice: { kind: 'wrong-account', tiedEmail: 'person@example.com' },
    text: /This device syncs with person@example\.com\./,
  },
  {
    notice: { kind: 'newer-version', found: 999, supported: 520, device: 'Phone' },
    text: /Newer schema version 999/,
  },
  {
    notice: { kind: 'currency-clash', code: 'XYZ', devices: ['Phone', 'Laptop'] },
    text: /XYZ has different decimals on Phone and Laptop\./,
  },
  { notice: { kind: 'join-choice' }, text: /both have data\. Combine them/ },
  { notice: { kind: 'brake', count: 1, device: 'Phone' }, text: /Phone deleted 1 item\. Apply/ },
  { notice: { kind: 'sign-in-expired' }, text: /^Sign-in expired$/ },
  { notice: { kind: 'restored', safetyId: null }, text: /restored from a Backup/ },
  { notice: { kind: 'safety-saved', safetyId: 'x' }, text: /Safety Backup saved\./ },
];

const ALL = LISTED.map((one) => one.notice);

async function openWith(notices: readonly SyncNotice[], path: string) {
  const b = await world.device();
  return openApp(b, path, { notices });
}

describe('all the notices at once', () => {
  it('§9 they are ordered as listed', () => {
    expect(orderNotices([...ALL].reverse())).toEqual(ALL);
  });

  it('§11 B5 the banner shows only the first', async () => {
    await openWith(ALL, '/');

    expect(await screen.findByText(must(LISTED[0]?.text), {}, SLOW)).toBeInTheDocument();
    for (const { text } of LISTED.slice(1)) {
      expect(screen.queryByText(text)).not.toBeInTheDocument();
    }
    expect(syncProblemLinks().length).toBeGreaterThan(0);
  });

  it('§11 B6 Data & Backup pins every one, in that order, and no banner', async () => {
    await openWith(ALL, DATA);
    await screen.findByText(must(LISTED[0]?.text), {}, SLOW);

    const section = await syncSection();
    const lines = LISTED.map(({ notice, text }) => {
      const found = within(section).getAllByText(text);
      // M5.1's sign-in state may say "Sign-in expired" as well.
      if (notice.kind !== 'sign-in-expired') expect(screen.getAllByText(text)).toHaveLength(1);
      return must(found[0]);
    });
    lines.slice(1).forEach((line, at) => {
      const before = must(lines[at]);
      expect(before.compareDocumentPosition(line)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });
  });

  it('§9 two real ones: the status lists "removed" before "restored", on screen too', async () => {
    const { b } = await state.restoredElsewhere(world);
    await b.check();
    world.drive.seed(removedFileName((await tieId(b)) ?? ''), '{}');
    await b.check();
    expect(b.status().notices.map((one) => one.kind)).toEqual(['removed', 'restored']);

    await openApp(b, DATA);

    const section = await syncSection();
    const removed = await within(section).findByText(must(LISTED[1]?.text), {}, SLOW);
    const restored = await within(section).findByText(must(LISTED[8]?.text), {}, SLOW);
    expect(removed.compareDocumentPosition(restored)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it.each([
    { first: 'sign-in-expired', from: 7, text: /^Sign-in expired$/ },
    { first: 'restored', from: 8, text: /restored from a Backup/ },
  ])('the next in turn leads the banner: $first', async ({ from, text }) => {
    await openWith(ALL.slice(from), '/');

    expect(await screen.findByText(text, {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByText(/Safety Backup saved\./)).not.toBeInTheDocument();
  });
});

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

const amountsIn = async (blob: Blob | undefined) =>
  dataOf((await blob?.text()) ?? '')
    .entries.map((row) => `${row.id} ${String(row.amount)}`)
    .sort();

const SAVED = [
  // `b` held its own "tea" of 12.00 when it replaced it with Drive's data.
  {
    notice: 'safety-saved',
    setUp: state.safetySaved,
    text: 'Safety Backup saved.',
    path: DATA,
    held: ['tea 1200'],
  },
  // "old" 11.00, "later" 12.00 and the never uploaded "mine" 13.00, before the take-over.
  {
    notice: 'restored',
    setUp: state.restoredElsewhere,
    path: DATA,
    text: 'Your data was restored from a Backup',
    held: ['later 1200', 'mine 1300', 'old 1100'],
  },
  {
    notice: 'restored in the banner',
    setUp: state.restoredElsewhere,
    path: '/',
    text: 'Your data was restored from a Backup',
    held: ['later 1200', 'mine 1300', 'old 1100'],
  },
];

async function openSaved(entry: (typeof SAVED)[number]) {
  const { b } = await entry.setUp(world);
  const app = await openApp(b, entry.path);
  const line = noticeLine(await screen.findByText(entry.text, {}, SLOW));
  return { b, app, line, button: (name: string) => within(line).getByRole('button', { name }) };
}

describe('Q8 the Safety Backup of a notice', () => {
  it.each(SAVED)('$notice: "Download Safety Backup" gives its file', async (entry) => {
    const files = recordFiles();
    const { app, button } = await openSaved(entry);

    await userEvent.setup().click(button('Download Safety Backup'));

    await waitFor(() => {
      expect(files).toHaveLength(1);
    }, SLOW);
    expect(files[0]?.name).toMatch(/\.json$/);
    expect(await amountsIn(files[0]?.blob)).toEqual(entry.held);
    expect(app.calls).toEqual(['downloadSafetyBackup']);
    // Downloading does not close the notice.
    expect(screen.getByText(entry.text)).toBeInTheDocument();
  });

  it.each(SAVED)('$notice: "Dismiss" closes it, also after a Reload', async (entry) => {
    const { b, app, button } = await openSaved(entry);

    await userEvent.setup().dblClick(button('Dismiss'));

    await waitFor(() => {
      expect(screen.queryByText(entry.text)).not.toBeInTheDocument();
    }, SLOW);
    expect(app.calls).toEqual(['dismissNotice']);
    await act(() => app.reload());
    await waitFor(() => {
      expect(b.status().ready).toBe(true);
    }, SLOW);
    await b.quiet();
    expect(b.status().notices).toEqual([]);
    expect(screen.queryByText(entry.text)).not.toBeInTheDocument();
  });

  it('offline: the text of §11, no file, and the notice stays', async () => {
    const files = recordFiles();
    const { b, button } = await openSaved(must(SAVED[0]));
    b.net.setOffline(true);

    await userEvent.setup().click(button('Download Safety Backup'));

    await waitFor(() => {
      expect(toasts().join(' ')).toContain('Google Drive is unavailable while offline');
    }, SLOW);
    expect(files).toEqual([]);
    expect(screen.getByText('Safety Backup saved.')).toBeInTheDocument();
    expect(button('Download Safety Backup')).toBeEnabled();
  });
});
