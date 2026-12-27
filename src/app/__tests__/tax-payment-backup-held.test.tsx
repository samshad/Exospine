/** Back does nothing while a Backup restore is written, so no tax is booked twice (#706). */
import { buildBackupSnapshot } from '@/db';
import { entrySeed } from '@/db/testing';
import type { EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';
import { taxSeed } from './helpers/tax-entry-seed';
import { PAGE, q3 } from './helpers/tax-filing-screen';
import {
  account,
  amountField,
  figure,
  openTaxPage,
  payments,
  pressRecord,
  type TaxPageApp,
} from './helpers/tax-payment';
import { payment } from './helpers/tax-payment-editor';

let opened: TaxPageApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

/** The Backup file of this Device with 100.00 of the 120.00 paid. */
async function backupWithPayment() {
  const rows = taxSeed(
    account('sav', 'Savings'),
    q3({ filedFigures: [figure(15000, 3000)] }),
    ...entrySeed([payment({ id: 'tax-1' as EntryId, accountId: 'sav' as never }, 10000)]),
  );
  const started = await memoryStart([...ONBOARDED, ...rows.slice(ONBOARDED.length)])();
  if (started.kind !== 'ready') throw new Error('No memory database for the Backup file.');
  const json = JSON.stringify(await buildBackupSnapshot(started.database.client));
  return new File([json], 'paid.json', { type: 'application/json' });
}

/** From the Tax page to Data & Backup, with the file chosen and RESTORE typed. */
async function chooseBackup() {
  const file = await backupWithPayment();
  const app = await openTaxPage({ collected: 15000, paid: 3000 });
  opened = app;
  await app.go('/settings/data-backup');
  await app.user.upload(await screen.findByLabelText('Restore backup file'), file);
  const dialog = within(await screen.findByRole('dialog'));
  await app.user.type(dialog.getByRole('textbox'), 'RESTORE');
  const confirm = async () => {
    await app.user.click(dialog.getByRole('button', { name: 'Restore' }));
    await app.settle();
  };
  return { app, confirm };
}

const back = async (app: TaxPageApp) => {
  await app.go(-1);
  await app.settle();
};
const onDataBackup = () => screen.queryByLabelText('Restore backup file') !== null;
const taxPage = () => screen.findByRole('region', { name: 'Tax Report' });

async function backLeaves(app: TaxPageApp) {
  await back(app);
  expect(await taxPage()).toBeInTheDocument();
}

describe('While a Backup restore is being written', () => {
  it('does nothing on Back, also not later, and lets the next Back go', async () => {
    const { app, confirm } = await chooseBackup();
    const open = app.holdWrites();
    await confirm();

    await back(app);
    expect(screen.getByRole('button', { name: 'Restoring…' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Tax Report' })).toBeNull();

    open();
    await app.settle();
    expect(await screen.findAllByText('Backup restored')).not.toHaveLength(0);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(onDataBackup()).toBe(true);
    await backLeaves(app);

    await app.go(PAGE);
    await pressRecord(app, 'Record payment');
    expect(amountField()).toHaveValue('20.00');
    expect(await payments(app)).toMatchObject([{ amount: 10000 }]);
  });

  it('holds Back from the press, before the screen is drawn again', async () => {
    const { app } = await chooseBackup();
    const open = app.holdWrites();
    screen.getByRole('button', { name: 'Restore' }).click();
    await back(app);
    expect(onDataBackup()).toBe(true);
    open();
    await app.settle();
  });

  it('keeps the links of the app under the dialog, out of reach', async () => {
    const { app, confirm } = await chooseBackup();
    const open = app.holdWrites();
    await confirm();
    await app.user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Restoring…' })).toBeInTheDocument();
    expect(screen.queryAllByRole('link')).toEqual([]);
    const links = screen.getAllByRole('link', { hidden: true });
    for (const link of links) {
      await expect(app.user.click(link)).rejects.toThrow('pointer-events: none');
    }
    for (let press = 0; press < 5; press += 1) {
      await app.user.tab();
      expect(links).not.toContain(document.activeElement);
    }
    open();
    await app.settle();
  });

  it('lets Back go after a Restore refused for unsaved changes', async () => {
    const { app, confirm } = await chooseBackup();
    app.refuse();
    await app.write('waits', { sql: 'DELETE FROM entries WHERE 0' });
    await confirm();
    await app.settle();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await backLeaves(app);
  });

  it('lets Back go after a Restore that failed', async () => {
    const { app, confirm } = await chooseBackup();
    app.refuse();
    await confirm();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await backLeaves(app);
  });
});
