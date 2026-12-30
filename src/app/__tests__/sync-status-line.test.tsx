/**
 * Plan §11 B6 and its Texts (QB2): the status line of Data & Backup in every state, on the real
 * Sync and the fake Drive. Texts not named by the plan are those of the Frontend report.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type CivilDate, formatCivilDate } from '@/domain';

import { deleteBinItemStatement } from '../../db/repositories/recently-deleted-statements';
import {
  addEntry,
  deleteEntry,
  deviceFiles,
  entryStatement,
  ownFileName,
} from '../../db/__tests__/helpers/sync-data';
import { createWorld, type Device } from '../../db/__tests__/helpers/sync-devices';
import { restoredElsewhere } from '../../db/__tests__/helpers/sync-scenarios';
import { syncSection } from './helpers/sign-in-screen';
import { seedNewerFile } from './helpers/sync-notice-states';
import { DATA, must, openApp, type OpenOptions, SLOW } from './helpers/sync-screen';

vi.mock('@/shared/lib/sign-in-offered', () => ({ SIGN_IN_OFFERED: true }));

const world = createWorld();
afterEach(() => {
  cleanup();
  world.end();
  vi.useRealTimers();
});

const UNREAD = "Couldn't read the Sync status. Reload to try again.";
const FULL = 'Google Drive is full. Free some space, and the upload goes on by itself.';
const BUSY = 'Google Drive is busy. Trying again soon.';
const UNREACHED = "Couldn't reach Google Drive. Trying again soon.";
const MISSING = "Couldn't find your data in Google Drive. Trying again soon.";
const damaged = (device: string) =>
  `Couldn't read the data of ${device}. Open Exospine there to mend it.`;
/** The plan names no format for <time>: the app's date, then hours and minutes of that upload. */
function upToDateText(device: Device) {
  const at = new Date(must(device.status().lastUploadAt));
  const two = (part: number) => String(part).padStart(2, '0');
  const month = two(at.getMonth() + 1);
  const day = `${String(at.getFullYear())}-${month}-${two(at.getDate())}` as CivilDate;
  const time = `${two(at.getHours())}:${two(at.getMinutes())}`;
  return `Up to date. Last upload ${formatCivilDate(day)} ${time}.`;
}

/** How each status line begins or ends: the section holds one of them, once. */
const STATES =
  /waiting to upload|Waiting to sync|Uploading…|Up to date|Drive is full|Drive is busy|Couldn't reach|Couldn't find your data|read the Sync status/g;

/** The one status line is this, whole, and no line of another state stands beside it. */
async function line(text: string) {
  const section = await syncSection();
  const found = await within(section).findByText(text, {}, SLOW);
  expect(section.textContent.match(STATES)).toHaveLength(1);
  expect(section.textContent).not.toMatch(/\b0 changes?\b/);
  return found;
}

/** `b`, up to date with `rent`, with Data & Backup open. */
async function opened(options?: OpenOptions) {
  const b = await world.device({ seed: [entryStatement('rent')] });
  const app = await openApp(b, DATA, options);
  await syncSection();
  return { app, b };
}

/** Sync has nothing left to send, and the line says when it last sent. */
const upToDate = async (b: Device) => {
  await b.quiet();
  await waitFor(() => {
    expect(b.status().activity).toBe('up-to-date');
  }, SLOW);
  await line(upToDateText(b));
  expect(b.status().waiting).toBe(0);
};

describe('§11 the status line', () => {
  it('up to date, with the time of the last upload', async () => {
    const { b } = await opened();
    await upToDate(b);
    // Only the date is faked, so Sync's timers run: the upload gets a time this test sets.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 2, 9, 14, 5));
    await addEntry(b, 'coffee');
    await b.quiet();
    // A later look at Drive uploads nothing, so it does not move that time.
    vi.setSystemTime(new Date(2027, 2, 9, 15, 30));
    await b.check();
    const day = formatCivilDate('2027-03-09' as CivilDate);
    await line(`Up to date. Last upload ${day} 14:05.`);
  });

  it('"Uploading…" while an upload is under way', async () => {
    const { b } = await opened();
    await upToDate(b);
    const release = b.net.hold('update');

    await addEntry(b, 'coffee');

    await line('Uploading…');
    release();
    await upToDate(b);
  });

  it('offline: "1 change", then "3 changes"', async () => {
    const { b } = await opened();
    await upToDate(b);
    b.net.setOffline(true);

    // Nothing waits yet. The plan gives no text for this state: only "Up to date" may not stand.
    await b.check();
    const section = await syncSection();
    await waitFor(() => {
      expect(section.textContent).not.toMatch(/Up to date/);
    }, SLOW);

    await addEntry(b, 'coffee');
    await line('Offline, 1 change waiting to upload');

    await addEntry(b, 'tea');
    await addEntry(b, 'cake');
    await line('Offline, 3 changes waiting to upload');
  });

  it('online with Sync paused: "1 change", then "2 changes"', async () => {
    const { b } = await opened();
    await upToDate(b);
    await seedNewerFile(world, b);
    await b.check();

    await addEntry(b, 'coffee');
    await line('1 change waiting to upload');

    await addEntry(b, 'tea');
    await line('2 changes waiting to upload');
  });

  it('only a Recently Deleted copy left to send: "Waiting to sync", never "0 changes"', async () => {
    const { b } = await opened();
    await deleteEntry(b, 'rent', 5000);
    await b.quiet();
    await upToDate(b);
    await seedNewerFile(world, b);
    await b.check();
    const [kept] = await b.query<{ id: string }>('SELECT id FROM recently_deleted');

    await b.save('bin:drop', [deleteBinItemStatement(must(kept).id)]);

    await line('Waiting to sync');
  });

  it.each([
    { fault: 'full', text: FULL },
    { fault: 'busy', text: BUSY },
    { fault: 'failed', text: UNREACHED },
  ] as const)('an upload answered "$fault" says so', async ({ fault, text }) => {
    const { b } = await opened();
    await upToDate(b);
    world.drive.failNext('update', fault, { retryAfterMs: 600_000 });

    await addEntry(b, 'coffee');

    await line(text);
  });

  it('missing: the data to take over is in no file of Drive', async () => {
    const { a, b } = await restoredElsewhere(world);
    const name = await ownFileName(a);
    a.close();
    await world.drive.remove(must(deviceFiles(world.drive).find((one) => one.name === name)).id);

    await openApp(b, DATA);

    await line(MISSING);
  });

  it('damaged files are named by their Devices, one line each', async () => {
    const { b } = await opened();
    await upToDate(b);
    const own = must(deviceFiles(world.drive)[0]);
    for (const [id, deviceName] of [
      ['one', 'Study laptop'],
      ['two', 'Kitchen phone'],
    ] as const) {
      world.drive.seed(`v1-device-${id}.json`, '{ not a file', { ...own.properties, deviceName });
    }

    await b.check();

    const section = await syncSection();
    for (const name of ['Study laptop', 'Kitchen phone']) {
      expect(await within(section).findByText(damaged(name), {}, SLOW)).toBeVisible();
    }
    expect(section.textContent.match(/Couldn't read the data of/g)).toHaveLength(2);
    await upToDate(b);
  });
});

/** Every button of the Google Sync section. */
const buttons = async () => within(await syncSection()).queryAllByRole('button');
const isOff = (button: HTMLElement) =>
  button.matches(':disabled') || button.getAttribute('aria-disabled') === 'true';

async function busyLine() {
  const section = await syncSection();
  return waitFor(() => must(section.querySelector('[aria-busy="true"]')), SLOW);
}

describe('§11 before the first status', () => {
  it('an empty busy line, nothing to press, never "up to date" or 0', async () => {
    const { app, b } = await opened({ unread: true });

    expect((await busyLine()).textContent).toBe('');
    const section = await syncSection();
    expect(section.textContent).not.toMatch(STATES);
    expect(section.textContent).not.toMatch(/up to date|\b0\b/i);
    const offered = await buttons();
    expect(offered.length).toBeGreaterThan(0);
    for (const button of offered) expect(isOff(button)).toBe(true);

    act(() => {
      app.read();
    });

    await upToDate(b);
    expect(section.querySelector('[aria-busy="true"]')).toBeNull();
    for (const name of ['Logout', 'Save']) {
      expect(within(section).getByRole('button', { name })).toBeEnabled();
    }
  });

  it('says after 10 seconds, not before, that the status could not be read', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    await opened({ unread: true });
    await busyLine();

    await act(() => vi.advanceTimersByTimeAsync(8_000));
    expect(screen.queryByText(UNREAD)).not.toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(2_500));
    await line(UNREAD);
    const offered = await buttons();
    expect(offered.length).toBeGreaterThan(0);
    for (const button of offered) expect(isOff(button)).toBe(true);
  });
});
