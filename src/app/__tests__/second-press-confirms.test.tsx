import type { AccountId } from '@/domain';
import { pressAt } from '@/test/press-at';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account, entryTarget, itemRow, lunch, renderBin } from './helpers/bin-app';
import { ARCHIVED_FLEXIBLE, ARCHIVED_PLAN } from './helpers/loan-archive-setup';
import { dialog, openLoanEditor, savedLoan } from './helpers/loan-editor-setup';
import { opener, saveThenPress, saveThenPressBehind } from './helpers/press-behind';
import { startClock } from './helpers/schedule-app';
import { askClear, askRestore } from './helpers/settings-confirms';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const button = (name: string) => screen.findByRole('button', { name });
const inDialog = (box: HTMLElement, name: string) => within(box).getByRole('button', { name });

/** The dialog leaves with its page before every read behind it is done. */
const NEVER = new Promise<never>(() => undefined);

describe('A second press on the spot of a settings confirm does nothing', () => {
  async function openRestore() {
    const { input, ...asked } = await askRestore();
    // "Restore from a file" presses the file input.
    let chosen = false;
    input.addEventListener('click', () => {
      chosen = true;
    });
    const behind = {
      target: () => screen.getByRole('button', { name: 'Restore from a file' }),
      acted: () => chosen,
    };
    return { ...asked, behind };
  }

  it('after Restore Backup', async () => {
    const { save, behind } = await openRestore();
    await saveThenPress(save, behind);
  });

  it('after a Restore Backup that failed', async () => {
    const { save, behind, stop } = await openRestore();
    stop();
    await saveThenPress(save, behind);
  });

  it('after Restore Backup, while the app is still being read again', async () => {
    const { save, control } = await askRestore();
    // The first-run gate shows nothing until this read is done, so the press lands on the bare page.
    control.holdReads = { match: /FROM synced_settings WHERE key = /, until: NEVER };
    let reached = false;
    const listener = new AbortController();
    document.body.addEventListener(
      'click',
      ({ target }) => {
        reached ||= target === document.body;
      },
      { signal: listener.signal },
    );
    await saveThenPress(save, { target: () => document.body, acted: () => reached });
    listener.abort();
  });

  async function openClear() {
    const { control, save } = await askClear();
    const welcome = () => screen.queryByRole('heading', { name: 'Welcome to Exospine' });
    const pressTwice = () =>
      saveThenPress(
        save,
        {
          target: () => screen.getByRole('button', { name: 'Get Started' }),
          acted: () => welcome() === null,
        },
        () => {
          expect(welcome()).not.toBeNull();
        },
      );
    return { control, pressTwice };
  }

  it('after Clear This Device', async () => {
    const { pressTwice } = await openClear();
    await pressTwice();
  });

  it('after Clear This Device, while Settings is still being read again', async () => {
    const { control, pressTwice } = await openClear();
    control.holdReads = { match: /FROM synced_settings WHERE key IN/, until: NEVER };
    await pressTwice();
  });
});

describe('A second press on the spot of a Recently Deleted confirm does nothing', () => {
  /** Lunch a was on an Account that is closed now; Lunch b keeps the page from going empty. */
  const bin = () =>
    renderBin(
      [
        {
          group: 'a',
          at: Date.now() - 2000,
          targets: [entryTarget(lunch('a', { accountId: 'old' as AccountId }))],
        },
        { group: 'b', at: Date.now() - 1000, targets: [entryTarget(lunch('b'))] },
      ],
      [account('old', 'Old', true)],
    );
  const emptyNow = ['Empty now', 'Empty Recently Deleted?'] as const;

  async function pressInRow(user: ReturnType<typeof bin>['user'], name: string) {
    await user.click(within(await itemRow('Lunch a')).getByRole('button', { name }));
  }

  it('after Delete forever', async () => {
    const { user } = bin();
    await pressInRow(user, 'Delete forever');
    const box = await dialog('Delete forever?');
    await saveThenPressBehind(inDialog(box, 'Delete forever'), ...emptyNow);
  });

  it('after Empty now', async () => {
    const { user, rows } = bin();
    await itemRow('Lunch a');
    // The write keeps retrying, so the page keeps its rows and its button.
    await rows(`CREATE TRIGGER refuse_empty BEFORE DELETE ON recently_deleted
      BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
    await user.click(await button('Empty now'));
    const box = await dialog('Empty Recently Deleted?');
    await saveThenPressBehind(inDialog(box, 'Empty now'), ...emptyNow);
  });

  async function askAccount() {
    const app = bin();
    await pressInRow(app.user, 'Restore');
    return { ...app, save: inDialog(await dialog('Account is closed'), 'Restore') };
  }

  it('after a restore to another Account', async () => {
    const { save } = await askAccount();
    await saveThenPressBehind(save, ...emptyNow);
  });

  it('after a restore of an item that is gone', async () => {
    const { save, rows } = await askAccount();
    await rows("DELETE FROM recently_deleted WHERE title = 'Lunch a'");
    await saveThenPressBehind(save, ...emptyNow);
  });

  it('after a restore that was refused', async () => {
    const { save, stop } = await askAccount();
    stop();
    await saveThenPressBehind(save, ...emptyNow);
  });

  it('after a restore straight from the row, which closed no dialog', async () => {
    bin();
    const save = within(await itemRow('Lunch b')).getByRole('button', { name: 'Restore' });
    await saveThenPressBehind(save, ...emptyNow, () => {
      expect(screen.queryByRole('listitem', { name: 'Lunch b' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Empty now' })).toBeEnabled();
    });
  });
});

describe('A second press on the spot of a Loan confirm does nothing', () => {
  const LOAN = '/plan/loans/loan-1';
  const edit = opener('Edit', 'Edit loan', 'link');

  it('after Archive', async () => {
    openLoanEditor(LOAN, savedLoan());
    const archive = await button('Archive');
    await waitFor(() => {
      expect(archive).toBeEnabled();
    });
    pressAt(archive, 300, 300);
    await saveThenPress(inDialog(await dialog('Archive loan?'), 'Archive loan'), edit);
  });

  it.each(['Turn plan back on', 'Restore without plan'])('after Restore: %s', async (name) => {
    openLoanEditor(LOAN, ARCHIVED_PLAN);
    pressAt(await button('Restore'), 300, 300);
    await saveThenPress(inDialog(await dialog('Turn the plan back on?'), name), edit);
  });

  it('but works after a Restore that asked nothing', async () => {
    openLoanEditor(LOAN, ARCHIVED_FLEXIBLE);
    pressAt(await button('Restore'), 100, 100);
    await waitFor(
      () => {
        expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull();
      },
      { interval: 5 },
    );
    pressAt(screen.getByRole('link', { name: 'Edit' }), 100, 100);
    expect(await dialog('Edit loan')).toBeVisible();
  });

  it('after Delete in the Loan editor', async () => {
    openLoanEditor(`${LOAN}/edit`, savedLoan());
    const editor = await dialog('Edit loan');
    await saveThenPress(
      await within(editor).findByRole('button', { name: 'Delete' }),
      opener('New loan', 'New loan', 'link'),
    );
  });
});
