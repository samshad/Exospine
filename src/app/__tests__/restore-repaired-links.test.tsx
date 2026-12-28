import {
  buildBackupSnapshot,
  computeBackupChecksum,
  type Database,
  type StartupResult,
} from '@/db';
import { categorySeed, createMemoryClient, entrySeed, testCategory, testEntry } from '@/db/testing';
import type { BackupData, CategoryId, EntryId, MinorUnits } from '@/domain';
import { moneyMatch } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import {
  faultyApp,
  isRestore,
  refuse,
  typeAndRestore,
  type User,
} from './helpers/restore-clear-app';

const DATA = '/settings/data-backup';
const ONE = 'Backup restored. 1 broken link in the file was repaired.';
const THREE = 'Backup restored. 3 broken links in the file were repaired.';
const NONE = 'Backup restored';
const FAILED = "Couldn't restore backup: it could not be saved. Nothing was changed. Try again.";

const DINING = testCategory({ id: 'cat-dining' as CategoryId, name: 'Dining' });
const SNACKS = testCategory({ id: 'cat-snacks' as CategoryId, name: 'Snacks' });
const SOURCE = [
  ...ONBOARDED,
  ...categorySeed([DINING, SNACKS]),
  ...entrySeed([
    testEntry({
      id: 'entry-restored' as EntryId,
      title: 'Restored Lunch',
      categoryId: DINING.id,
      amount: 1200 as MinorUnits,
    }),
  ]),
];

type Tamper = (data: BackupData) => BackupData;

const healthy: Tamper = (data) => data;
const lostCategory: Tamper = (data) => ({
  ...data,
  entries: data.entries.map((row) => ({ ...row, category_id: 'cat-gone' })),
});
/** The lost Category, a lost Goal on the same Entry, and a Category whose parent is gone. */
const threeBroken: Tamper = (data) => {
  const one = lostCategory(data);
  return {
    ...one,
    entries: one.entries.map((row) => ({ ...row, goal_id: 'goal-gone' })),
    categories: one.categories.map((row) =>
      row.id === SNACKS.id ? { ...row, parent_id: 'cat-gone-parent' } : row,
    ),
  };
};

/** A sealed Backup of SOURCE with its rows changed by `tamper`. */
async function backupFile(tamper: Tamper): Promise<File> {
  const source = await memoryStart(SOURCE)();
  if (source.kind !== 'ready') throw new Error('no fixture');
  const envelope = await buildBackupSnapshot(source.database.client);
  const data = tamper(envelope.data);
  const sealed = { ...envelope, data, checksum: await computeBackupChecksum(data) };
  return new File([JSON.stringify(sealed)], 'b.json', { type: 'application/json' });
}

async function restore(user: User, file: File) {
  await user.upload(await screen.findByLabelText<HTMLInputElement>('Restore backup file'), file);
  await typeAndRestore(user, await screen.findByRole('dialog'));
}

/** What the status line and the toasts each say about a finished Restore. */
function notices() {
  const restored = (elements: Iterable<Element>) =>
    [...elements].map((element) => element.textContent).filter((text) => text.includes(NONE));
  return {
    line: restored(within(screen.getByRole('main')).queryAllByRole('status')),
    toast: restored(document.querySelectorAll('[data-sonner-toast]')),
  };
}

const bothSay = (text: string) =>
  waitFor(() => {
    expect(notices()).toEqual({ line: [text], toast: [text] });
  });

/** A page whose data outlives it, so it can be reloaded. */
function open() {
  const boot = memoryStart(ONBOARDED);
  let opened: Promise<StartupResult> | undefined;
  const start = () => (opened ??= boot());
  const render = () => renderApp({ path: DATA, from: '/entries', historyKey: 'k1', start });
  let view = render();
  const reload = () => {
    view.unmount();
    act(() => {
      toast.dismiss();
    });
    view = render();
  };
  const back = () => act(() => view.router.navigate(-1));
  const database = async (): Promise<Database> => {
    const result = await start();
    if (result.kind !== 'ready') throw new Error('not started');
    return result.database;
  };
  return { reload, back, database };
}

/**
 * The app over a database whose reads wait, from the moment a Restore is written until
 * `release`, as a slow worker's would. Answering at once never makes the screen again.
 */
function heldAfterRestore() {
  let held: Promise<unknown> = Promise.resolve();
  let release = (): void => undefined;
  const start = memoryStart(ONBOARDED, undefined, async () => {
    const real = await createMemoryClient();
    return {
      ...real,
      query: async (sql, params) => {
        await held;
        return real.query(sql, params);
      },
      transaction: async (statements, options) => {
        await real.transaction(statements, options);
        if (isRestore(statements)) {
          held = new Promise((resolve) => {
            release = () => {
              resolve(undefined);
            };
          });
        }
      },
    };
  });
  return {
    start,
    release: () => {
      release();
    },
  };
}

async function expectRepairedEntry() {
  const row = (await screen.findByText('Restored Lunch')).closest('button');
  expect(row).toHaveTextContent(moneyMatch('12.00'));
}

async function expectNoNotice() {
  expect(await screen.findByRole('heading', { name: 'Data & Backup' })).toBeInTheDocument();
  expect(await screen.findByLabelText('Restore backup file')).toBeInTheDocument();
  expect(notices()).toEqual({ line: [], toast: [] });
  expect(screen.queryByText(/broken link/)).not.toBeInTheDocument();
}

beforeEach(() => {
  vi.setSystemTime(new Date('2026-12-14T12:00:00Z'));
});

afterEach(() => {
  act(() => {
    toast.dismiss();
  });
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Restore of a Backup with broken links (#695)', () => {
  it.each([
    { name: 'three links are broken', tamper: threeBroken, text: THREE },
    { name: 'one link is broken', tamper: lostCategory, text: ONE },
    { name: 'no link is broken', tamper: healthy, text: NONE },
  ])('says so in the status line and the toast when $name', async ({ tamper, text }) => {
    const user = userEvent.setup();
    renderApp({ path: DATA, seed: ONBOARDED });

    await restore(user, await backupFile(tamper));

    await bothSay(text);
  });

  it('keeps the status line when the Restore makes the screen again', async () => {
    const user = userEvent.setup();
    const app = heldAfterRestore();
    renderApp({ path: DATA, start: app.start });
    const before = await screen.findByRole('heading', { name: 'Data & Backup' });

    try {
      await restore(user, await backupFile(threeBroken));
      await waitFor(
        () => {
          expect(before).not.toBeInTheDocument();
        },
        { timeout: 4000 },
      );
    } finally {
      app.release();
    }

    // The toast comes when the Restore has finished; the line is there by then or never.
    await waitFor(
      () => {
        expect(document.querySelector('[data-sonner-toast]')).toHaveTextContent(THREE);
      },
      { timeout: 4000 },
    );
    expect(notices()).toEqual({ line: [THREE], toast: [THREE] });
  });

  it('shows the repaired data after Reload and Back', async () => {
    const user = userEvent.setup();
    const page = open();
    await restore(user, await backupFile(threeBroken));
    await bothSay(THREE);

    page.reload();
    expect(await screen.findByRole('heading', { name: 'Data & Backup' })).toBeInTheDocument();
    await page.back();

    await expectRepairedEntry();
    const { client } = await page.database();
    expect(await client.query('SELECT category_id, goal_id, amount FROM entries')).toEqual([
      { category_id: null, goal_id: null, amount: 1200 },
    ]);
    expect(
      await client.query('SELECT parent_id FROM categories WHERE id = ?', [SNACKS.id]),
    ).toEqual([{ parent_id: null }]);
  });

  it('shows no notice on an untouched Data & Backup screen, also after Reload', async () => {
    const page = open();
    await expectNoNotice();

    page.reload();

    await expectNoNotice();
  });

  it('says the same count when the same file is chosen again after storage refused it', async () => {
    const user = userEvent.setup();
    const app = faultyApp();
    renderApp({ path: DATA, start: app.start });
    const file = await backupFile(threeBroken);
    app.control.on = (statements) => {
      if (isRestore(statements)) refuse();
    };
    await restore(user, file);
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    expect(notices()).toEqual({ line: [], toast: [] });
    expect(await app.db().client.query('SELECT title FROM entries')).toEqual([]);

    app.control.on = () => undefined;
    await restore(user, file);

    await bothSay(THREE);
    expect(await app.db().client.query('SELECT title, category_id, goal_id FROM entries')).toEqual([
      { title: 'Restored Lunch', category_id: null, goal_id: null },
    ]);
  });
});
