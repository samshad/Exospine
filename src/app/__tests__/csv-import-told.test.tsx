import { act, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openFiled } from './helpers/filed-app';
import { DELETE_CASH, LATE, NOTHING, ONE_COMPLETE, sending, told } from './helpers/import-told';
import { BANK_FILE, ID_FILE, openImport, SECOND_FILE } from './helpers/import-twice';
import { ONBOARDED } from './helpers/render-app';
import { taxSeed } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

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

describe('A CSV import that ends is told once (#700)', () => {
  it('saved while the file picker is open: one message', async () => {
    const app = await openImport();
    const land = await sending(app);
    await app.user.click(await app.button('Choose another file'));
    expect(told()).toEqual(NOTHING);
    await land();
    await waitFor(() => {
      expect(told()).toEqual(ONE_COMPLETE);
    });
    expect(await app.titles()).toEqual(ONCE);
  }, 30_000);

  it('saved while the person is on another screen: one message', async () => {
    const app = await openImport();
    const land = await sending(app);
    await app.go('/settings');
    await land();
    await waitFor(() => {
      expect(told()).toEqual(ONE_COMPLETE);
    });
  }, 30_000);

  it('saved while a second file is on the page: one message, the second file stays', async () => {
    const app = await openImport();
    const land = await sending(app);
    await app.user.click(await app.button('Choose another file'));
    await app.pick(SECOND_FILE, 'second.csv');
    await land();
    await waitFor(() => {
      expect(told()).toEqual(ONE_COMPLETE);
    });
    expect(screen.getByRole('heading', { name: 'Import Check' })).toBeVisible();
    expect(screen.getByText(/second\.csv/)).toBeVisible();
  }, 30_000);

  it('saved after the page is opened again with no file: one message, not two', async () => {
    const app = await openImport();
    const land = await sending(app);
    await app.go('/settings');
    await app.go('/settings/data-backup/import');
    await screen.findByLabelText('Choose CSV file');
    await land();
    await waitFor(() => {
      expect(told()).toEqual(ONE_COMPLETE);
    });
  }, 30_000);

  it('saved while the page shows the file: the page says it, and nothing else', async () => {
    const app = await openImport();
    const land = await sending(app);
    await land();
    await app.done(2);
    expect(told()).toEqual({ ...NOTHING, complete: 1, counts: 1 });
    expect(screen.getByText('Import Complete').tagName).toMatch(/^H/);
  }, 30_000);

  it('refused while the person is on Settings: the lasting message, once', async () => {
    const app = await openImport();
    const land = await sending(app, ID_FILE);
    await app.go('/settings');
    await app.meanwhile(DELETE_CASH);
    await land();
    await waitFor(() => {
      expect(told()).toEqual({ ...NOTHING, lasting: 1 });
    });
    const list = screen.getByRole('group', { name: 'Changes not saved' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(await app.titles()).toEqual([]);
  }, 30_000);

  it('refused while a second file is on the page: the lasting message, once', async () => {
    const app = await openImport();
    const land = await sending(app, ID_FILE);
    await app.user.click(await app.button('Choose another file'));
    await app.pick(SECOND_FILE, 'second.csv');
    await app.meanwhile(DELETE_CASH);
    await land();
    await waitFor(() => {
      expect(told()).toEqual({ ...NOTHING, lasting: 1 });
    });
  }, 30_000);

  it('refused while the page shows the file: the page says it, and nothing else', async () => {
    const app = await openImport();
    const land = await sending(app, ID_FILE);
    await app.meanwhile(DELETE_CASH);
    await land();
    await waitFor(() => {
      expect(told()).toEqual({ ...NOTHING, refused: 1 });
    });
  }, 30_000);

  it('refused at a later try, with the page gone: the lasting message, once', async () => {
    const app = await openImport();
    await app.pick(ID_FILE);
    app.refuse();
    await app.confirm();
    await app.go('/settings');
    await app.meanwhile(DELETE_CASH);
    app.work();
    await app.wait30s();
    await waitFor(() => {
      expect(told()).toEqual({ ...NOTHING, lasting: 1 });
    });
  }, 30_000);

  it('says nothing of an import given up by "Clear This Device"', async () => {
    const app = await openImport();
    await app.pick(BANK_FILE);
    app.refuse();
    await app.confirm();
    app.work();
    await app.go('/settings');
    await app.user.click(await app.button('Clear This Device'));
    await app.user.type(await screen.findByLabelText('Type CLEAR to confirm'), 'CLEAR');
    await app.user.click(screen.getByRole('button', { name: 'Clear This Device' }));
    await screen.findByRole('heading', { name: /Welcome to Exospine/i });
    // At once: after 4 s a toast goes by itself, and this would prove nothing.
    await waitFor(() => {
      expect(told()).toEqual(NOTHING);
    });
    await app.meanwhile(ONBOARDED);
    await app.lookAgain();
    await app.wait30s();
    expect(told()).toEqual(NOTHING);
  }, 30_000);

  it('says nothing after "Go back" on the filed-return question', async () => {
    const app = openFiled('/settings/data-backup/import', taxSeed(taxFiling('q3')));
    await app.user.upload(
      await screen.findByLabelText('Choose CSV file'),
      new File(
        [
          'date,title,amount,currency,type,category_name,account,book,paid\n',
          '2026-08-10,b,113.00,CAD,,Salary,Business Chequing,Shop,yes',
        ],
        'bank.csv',
        { type: 'text/csv' },
      ),
    );
    const confirm = await screen.findByRole('button', { name: 'Confirm Import' });
    await waitFor(() => {
      expect(confirm).toBeEnabled();
    });
    await app.user.click(confirm);
    const asked = await screen.findByRole('dialog', { name: 'Change a filed return?' });
    await app.user.click(within(asked).getByRole('button', { name: 'Go back' }));
    await waitFor(() => {
      expect(confirm).toBeEnabled();
    });
    expect(screen.queryByText('Import Complete')).not.toBeInTheDocument();
    expect(screen.queryByText(LATE)).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  }, 30_000);
});
