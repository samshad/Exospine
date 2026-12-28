import type { StartupResult } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { EntryId, MinorUnits } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { chooseBackup } from './helpers/restore-clear-app';

const DATA = '/settings/data-backup';
const IMPORT = '/settings/data-backup/import';
const SEED = [
  ...ONBOARDED,
  ...entrySeed([
    testEntry({ id: 'e-kept' as EntryId, title: 'Kept Lunch', amount: 900 as MinorUnits }),
  ]),
];

/** A page whose data outlives it, so it can be reloaded. */
function open(path: string, from: string) {
  const boot = memoryStart(SEED);
  let opened: Promise<StartupResult> | undefined;
  const start = () => (opened ??= boot());
  const user = userEvent.setup();
  const render = () => renderApp({ path, from, historyKey: 'k1', start });
  let view = render();
  const go = (step: number) => act(() => view.router.navigate(step));
  const reload = () => {
    view.unmount();
    view = render();
  };
  const at = () => view.router.state.location.pathname;
  const titles = async () => {
    const result = await start();
    if (result.kind !== 'ready') throw new Error('not started');
    return result.database.client.query('SELECT title FROM entries');
  };
  return { user, go, reload, at, titles };
}

async function expectCleanData() {
  expect(await screen.findByRole('heading', { name: 'Data & Backup' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
}

async function expectCleanImport() {
  expect(await screen.findByLabelText('Choose CSV file')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Import Check' })).not.toBeInTheDocument();
}

/** A bank file on Import Check, with the Account changed from what the app picked. */
async function editImport(user: ReturnType<typeof userEvent.setup>) {
  await user.upload(
    await screen.findByLabelText('Choose CSV file'),
    new File(['Date,Description,Amount\n2026-12-01,Rent,-900.00'], 'bank.csv', {
      type: 'text/csv',
    }),
  );
  await user.click(await screen.findByRole('button', { name: 'Continue to Import Check' }));
  await user.click(
    await screen.findByRole('combobox', { name: 'Account mapping for Imported Account' }),
  );
  await user.click(await screen.findByRole('option', { name: /Cash/ }));
}

/** Chooses a Backup file and starts to type the word that restores it. */
async function editRestore(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await chooseBackup(user);
  await user.type(within(dialog).getByLabelText(/Type RESTORE/i), 'REST');
}

describe('Back and Reload on Data & Backup and on the import page (#700)', () => {
  it('Data & Backup, untouched: Reload opens it again, Back leaves it', async () => {
    const page = open(DATA, '/settings');
    await expectCleanData();
    page.reload();
    await expectCleanData();

    await page.go(-1);

    await waitFor(() => {
      expect(page.at()).toBe('/settings');
    });
  });

  it('Data & Backup with a chosen Backup: Reload forgets it and changes nothing', async () => {
    const page = open(DATA, '/settings');
    await editRestore(page.user);

    page.reload();

    await expectCleanData();
    expect(await page.titles()).toEqual([{ title: 'Kept Lunch' }]);
  });

  it('Data & Backup with a chosen Backup: Back leaves it and changes nothing', async () => {
    const page = open(DATA, '/settings');
    await editRestore(page.user);

    await page.go(-1);

    await waitFor(() => {
      expect(page.at()).toBe('/settings');
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    await page.go(1);
    await expectCleanData();
    expect(await page.titles()).toEqual([{ title: 'Kept Lunch' }]);
  });

  it('the import page, untouched: Reload opens the file choice, Back goes to the page before', async () => {
    const page = open(IMPORT, DATA);
    await expectCleanImport();
    page.reload();
    await expectCleanImport();

    await page.go(-1);

    await expectCleanData();
  });

  it('the import page after a choice: Reload forgets the file and saves nothing', async () => {
    const page = open(IMPORT, DATA);
    await editImport(page.user);

    page.reload();

    await expectCleanImport();
    expect(await page.titles()).toEqual([{ title: 'Kept Lunch' }]);
  });

  it('the import page after a choice: Back leaves, and Forward starts over', async () => {
    const page = open(IMPORT, DATA);
    await editImport(page.user);

    await page.go(-1);

    await expectCleanData();
    await page.go(1);
    await expectCleanImport();
    expect(await page.titles()).toEqual([{ title: 'Kept Lunch' }]);
  });
});
