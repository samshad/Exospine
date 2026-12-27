import { act, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DELETE_CASH, NOTHING, ONE_COMPLETE, sending, told } from './helpers/import-told';
import { BANK_FILE, ID_FILE, openImport } from './helpers/import-twice';
import { chooseBackup, typeAndRestore } from './helpers/restore-clear-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  act(() => {
    toast.dismiss();
  });
  vi.useRealTimers();
});

const ONCE = ['Fuel', 'Rent'];
const ONE_LASTING = { ...NOTHING, lasting: 1 };
/** A bank file whose rows go into the Cash Account. */
const CASH_BANK_FILE = [
  'Date,Description,Amount,Account',
  '2026-12-01,Rent,-900.00,Cash',
  '2026-12-02,Fuel,-60.00,Cash',
];

/** An import is kept, storage works again, and the person is on Data & Backup. */
async function keptThenBackupPage() {
  const app = await openImport();
  await app.pick(BANK_FILE);
  app.refuse();
  await app.confirm();
  app.work();
  await app.go('/settings/data-backup');
  return app;
}

describe('A Restore saves a kept import first, then replaces it (#700)', () => {
  it('says nothing of the import that is gone, and the file can be imported again', async () => {
    const app = await keptThenBackupPage();
    await typeAndRestore(app.user, await chooseBackup(app.user));
    expect((await screen.findAllByText('Backup restored')).length).toBeGreaterThan(0);
    // At once: after 4 s a toast goes by itself, and this would prove nothing.
    await waitFor(() => {
      expect(told()).toEqual(NOTHING);
    });
    expect(await app.titles()).toEqual([]);

    await app.go('/settings/data-backup/import');
    await app.pick(BANK_FILE);
    await app.confirm();
    await app.done(2);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);

  it('keeps the message when the Restore fails: the import is stored', async () => {
    const app = await keptThenBackupPage();
    // Only the Restore writes the name of the Account.
    app.refuseOnly('Cash');
    await typeAndRestore(app.user, await chooseBackup(app.user));
    expect((await screen.findAllByText(/^Couldn't restore backup/)).length).toBeGreaterThan(0);
    expect(told()).toEqual(ONE_COMPLETE);
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);
});

describe('An import that ends between two screens is told once (#700)', () => {
  it('refused with the file picker open: the page does not repeat it on the same file', async () => {
    const app = await openImport();
    const land = await sending(app, ID_FILE);
    await app.user.click(await app.button('Choose another file'));
    await app.meanwhile(DELETE_CASH);
    await land();
    await waitFor(() => {
      expect(told()).toEqual(ONE_LASTING);
    });
    await app.pick(ID_FILE);
    expect(told()).toEqual(ONE_LASTING);
  }, 30_000);

  it('refused on the column mapping step, which cannot say it: the lasting message', async () => {
    const app = await openImport();
    const land = await sending(app, CASH_BANK_FILE);
    await app.user.click(await app.button('Back to column mapping'));
    await app.meanwhile(DELETE_CASH);
    await land();
    await waitFor(() => {
      expect(told()).toEqual(ONE_LASTING);
    });
    await app.user.click(await app.button('Continue to Import Check'));
    await screen.findByRole('heading', { name: 'Import Check' });
    expect(told()).toEqual(ONE_LASTING);
  }, 30_000);

  it('refused while /onboarding is open: the lasting message waits for the way back', async () => {
    const app = await openImport();
    const land = await sending(app, ID_FILE);
    await app.go('/onboarding');
    await app.meanwhile(DELETE_CASH);
    await land();
    await app.go('/settings');
    await waitFor(() => {
      expect(told()).toEqual(ONE_LASTING);
    });
  }, 30_000);

  it.each([
    { name: 'saved: only the page says it', isRefused: false, headings: 1, all: ONE_COMPLETE },
    { name: 'refused: only the lasting message', isRefused: true, headings: 0, all: ONE_LASTING },
  ])(
    'the same file is picked on a new page while it is on its way, then $name',
    async ({ isRefused, headings, all }) => {
      const app = await openImport();
      const land = await sending(app, ID_FILE);
      await app.go('/settings');
      await app.go('/settings/data-backup/import');
      await app.pick(ID_FILE);
      if (isRefused) await app.meanwhile(DELETE_CASH);
      await land();
      await waitFor(() => {
        expect(told()).toEqual(all);
      });
      expect(screen.queryAllByRole('heading', { name: 'Import Complete' })).toHaveLength(headings);
    },
    30_000,
  );
});
